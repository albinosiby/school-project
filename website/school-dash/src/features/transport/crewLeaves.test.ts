import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_UID, getRow, rowsOf, seed, writes } from "@/test/render";
import { decideCrewLeave, saveCover } from "./crewLeaves";
import type { Bus, Crew, CrewCover, CrewLeave } from "./types";

const buses = [{ id: "bus_10", number: "BUS-10", driverId: "crw_td", driver: "Test Driver" }, { id: "bus_07", number: "7", driverId: "crw_rv", driver: "Ravi" }] as Bus[];
const crew = [
  { id: "crw_td", name: "Test Driver", role: "driver", status: "Active", busId: "bus_10", bus: "BUS-10" },
  { id: "crw_rv", name: "Ravi", role: "driver", status: "Active", busId: "bus_07", bus: "Bus 7" },
  { id: "crw_sp", name: "Suresh", role: "driver", status: "Active" },
] as Crew[];
const leave: CrewLeave = { id: "lv_td", crewId: "crw_td", name: "Test Driver", role: "driver", busId: "bus_10", type: "Sick", from: "2026-12-04", to: "2026-12-05", days: 2, reason: "Fever", status: "Pending" };
// the fake store keeps batch-written docs without their id; the real listener adds it (cov_{leaveId})
const ctx = () => ({ crew: rowsOf<Crew>("tr_crew"), buses, covers: rowsOf<CrewCover>("tr_covers").map((c) => ({ ...c, id: `cov_${c.leaveId}` })) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-04T09:00:00"));
  seed({ tr_crew: crew, tr_buses: buses, tr_crew_leaves: [leave] });
});
afterEach(() => { vi.useRealTimers(); });

describe("decideCrewLeave: the one decision path for crew leave", () => {
  it("approve with a replacement: leave decided, crew On leave for today, tr_covers/cov_{leaveId} scheduled", async () => {
    await decideCrewLeave(leave, "Approved", { note: " Get well ", coverCrewId: "crw_rv", ctx: ctx() });
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Approved", decidedBy: ADMIN_UID, decisionNote: "Get well" });
    expect(getRow("tr_crew", "crw_td")).toMatchObject({ status: "On leave", leaveFrom: "2026-12-04", leaveTo: "2026-12-05", leaveReason: "Sick: Fever", busId: "bus_10" });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ leaveId: "lv_td", busId: "bus_10", bus: "BUS-10", role: "driver", absentCrewId: "crw_td", absentName: "Test Driver",
      coverCrewId: "crw_rv", coverName: "Ravi", coverPrevBusId: "bus_07", from: "2026-12-04", to: "2026-12-05", status: "scheduled", createdBy: ADMIN_UID, updatedBy: ADMIN_UID });
    // one batch; the bus itself is left to the functions (14.12)
    expect(writes.map((w) => w.coll)).toEqual(["tr_crew_leaves", "tr_crew", "tr_covers"]);
  });

  it("approve without a replacement writes no cover; an empty note is removed, not stored as ''", async () => {
    await decideCrewLeave(leave, "Approved", { ctx: ctx() });
    expect(getRow<Record<string, unknown>>("tr_crew_leaves", "lv_td")).not.toHaveProperty("decisionNote");
    expect(rowsOf("tr_covers")).toHaveLength(0);
  });

  it("reject and reopen cancel the replacement and put the crew member back to Active", async () => {
    await decideCrewLeave(leave, "Approved", { coverCrewId: "crw_rv", ctx: ctx() });
    const approved = getRow<CrewLeave>("tr_crew_leaves", "lv_td")!;
    await decideCrewLeave({ ...approved, id: "lv_td" }, "Pending", { ctx: ctx() });
    const l = getRow<Record<string, unknown>>("tr_crew_leaves", "lv_td")!;
    expect(l.status).toBe("Pending");
    for (const k of ["decidedBy", "decidedAt", "decisionNote"]) expect(l).not.toHaveProperty(k);
    expect(getRow("tr_crew", "crw_td")).toMatchObject({ status: "Active", leaveFrom: "" });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ status: "cancelled" });

    await decideCrewLeave({ ...leave }, "Approved", { coverCrewId: "crw_sp", ctx: ctx() });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ status: "scheduled", coverCrewId: "crw_sp", coverPrevBusId: "" });
    await decideCrewLeave({ ...getRow<CrewLeave>("tr_crew_leaves", "lv_td")!, id: "lv_td" }, "Rejected", { note: "No spare driver", ctx: ctx() });
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Rejected", decisionNote: "No spare driver" });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ status: "cancelled" });
  });
});

describe("saveCover: assign / change / remove the replacement of an approved leave", () => {
  const approved = { ...leave, status: "Approved" as const };
  it("creates, changes (keeping createdAt/createdBy) and removes (cancelled, the doc stays)", async () => {
    await saveCover(approved, "crw_sp", ctx());
    const first = getRow<CrewCover>("tr_covers", "cov_lv_td")!;
    expect(first).toMatchObject({ coverCrewId: "crw_sp", coverName: "Suresh", status: "scheduled" });

    vi.setSystemTime(new Date("2026-12-04T10:00:00"));
    // the functions have made it active meanwhile
    seed({ tr_covers: [{ ...first, id: "cov_lv_td", status: "active" }] });
    await saveCover(approved, "crw_rv", ctx());
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ coverCrewId: "crw_rv", coverPrevBusId: "bus_07", status: "scheduled", createdAt: first.createdAt, createdBy: ADMIN_UID });

    const n = writes.length;
    await saveCover(approved, "crw_rv", ctx());
    expect(writes).toHaveLength(n); // same person again: nothing to write

    await saveCover(approved, "", ctx());
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ status: "cancelled", coverCrewId: "crw_rv" });
    expect(writes.slice(-1)[0]).toMatchObject({ op: "update", coll: "tr_covers" });
  });

  it("removing when there is no replacement writes nothing", async () => {
    await saveCover(approved, "", ctx());
    expect(writes).toHaveLength(0);
  });
});
