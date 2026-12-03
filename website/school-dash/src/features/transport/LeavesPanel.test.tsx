import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LeavesPanel } from "./LeavesPanel";
import { dialog, field, fieldError, getRow, renderUI, screen, seed, within, writes } from "@/test/render";

const crew = [{ id: "crw_002", name: "Suresh Yadav", role: "attendant", empId: "TR-1002", phone: "2", email: "a@x.test", status: "Active", busId: "bus_01", bus: "Bus 14" }];
// as the driver app writes it (lv_{crewId}_{millis}, no decision fields)
const leave = { id: "lv_crw_002_1730600000000", crewId: "crw_002", name: "Suresh Yadav", role: "attendant", busId: "bus_01", type: "Sick", from: "2026-11-02", to: "2026-11-04", days: 3,
  reason: "Fever", status: "Pending", appliedAt: "2026-11-01T08:00:00.000Z" };

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-03T10:00:00")); });
afterEach(() => { vi.useRealTimers(); });

describe("Crew leave decisions", () => {
  it("lists the pending request with its days", () => {
    seed({ tr_crew: crew, tr_crew_leaves: [{ ...leave, days: undefined }] });
    renderUI(<LeavesPanel />);
    expect(screen.getByText("Fever")).toBeInTheDocument();
    expect(screen.getByText("3 days")).toBeInTheDocument();
  });

  it("approves: Approved + decidedBy/decidedAt/decisionNote, and marks the crew member On leave for today", async () => {
    seed({ tr_crew: crew, tr_crew_leaves: [leave] });
    const { user } = renderUI(<LeavesPanel />);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const d = dialog("Approve leave");
    await user.type(field("Note (optional)", d), "Get well soon");
    await user.click(within(d).getByRole("button", { name: "Approve" }));
    const l = getRow<Record<string, unknown>>("tr_crew_leaves", leave.id)!;
    expect(l).toMatchObject({ status: "Approved", decidedBy: "admin_uid", decisionNote: "Get well soon", updatedBy: "admin_uid" });
    expect(String(l.decidedAt)).toMatch(/^2026-11-03T/);
    expect(getRow("tr_crew", "crw_002")).toMatchObject({ status: "On leave", leaveFrom: "2026-11-02", leaveTo: "2026-11-04", leaveReason: "Sick: Fever" });
    expect(await screen.findByText("Leave approved")).toBeInTheDocument();
  });

  it("does not mark the crew On leave for a leave that starts later", async () => {
    seed({ tr_crew: crew, tr_crew_leaves: [{ ...leave, from: "2026-11-10", to: "2026-11-11" }] });
    const { user } = renderUI(<LeavesPanel />);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(within(dialog("Approve leave")).getByRole("button", { name: "Approve" }));
    expect(getRow("tr_crew_leaves", leave.id)).toMatchObject({ status: "Approved" });
    expect(getRow<Record<string, unknown>>("tr_crew_leaves", leave.id)).not.toHaveProperty("decisionNote");
    expect(getRow("tr_crew", "crw_002")).toMatchObject({ status: "Active" });
  });

  it("requires a reason to reject, then writes Rejected", async () => {
    seed({ tr_crew: crew, tr_crew_leaves: [leave] });
    const { user } = renderUI(<LeavesPanel />);
    await user.click(screen.getByRole("button", { name: "Reject" }));
    const d = dialog("Reject leave");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(fieldError("Reason for rejection", d)).toBe("Please enter at least 5 characters.");
    expect(writes).toHaveLength(0);
    await user.type(field("Reason for rejection", d), "No cover on Bus 14");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(getRow("tr_crew_leaves", leave.id)).toMatchObject({ status: "Rejected", decidedBy: "admin_uid", decisionNote: "No cover on Bus 14" });
    expect(getRow("tr_crew", "crw_002")).toMatchObject({ status: "Active" });
  });

  it("reopens an approved leave: back to Pending, decision fields removed, crew member Active again", async () => {
    seed({ tr_crew: [{ ...crew[0]!, status: "On leave", leaveFrom: "2026-11-02", leaveTo: "2026-11-04", leaveReason: "Sick: Fever" }],
      tr_crew_leaves: [{ ...leave, status: "Approved", decidedBy: "admin_uid", decidedAt: "2026-11-02T05:00:00.000Z", decisionNote: "ok" }] });
    const { user } = renderUI(<LeavesPanel />);
    await user.click(screen.getByRole("tab", { name: /^Approved/ }));
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    const l = getRow<Record<string, unknown>>("tr_crew_leaves", leave.id)!;
    expect(l.status).toBe("Pending");
    for (const k of ["decidedBy", "decidedAt", "decisionNote"]) expect(l).not.toHaveProperty(k);
    expect(getRow("tr_crew", "crw_002")).toMatchObject({ status: "Active", leaveFrom: "", leaveTo: "" });
    expect(await screen.findByText("Moved back to pending")).toBeInTheDocument();
  });
});

describe("Replacement crew (contract 14.12)", () => {
  const buses = [{ id: "bus_10", number: "BUS-10", driverId: "crw_td", driver: "Test Driver" }, { id: "bus_07", number: "7", driverId: "crw_rv", driver: "Ravi" }];
  const drivers = [
    { id: "crw_td", name: "Test Driver", role: "driver", status: "Active", busId: "bus_10", bus: "BUS-10" },
    { id: "crw_rv", name: "Ravi", role: "driver", status: "Active", busId: "bus_07", bus: "Bus 7" },
    { id: "crw_sp", name: "Suresh", role: "driver", status: "Active" },
    { id: "crw_al", name: "Away Too", role: "driver", status: "Active" },
  ];
  const sick = { id: "lv_td", crewId: "crw_td", name: "Test Driver", role: "driver", busId: "bus_10", type: "Sick", from: "2026-11-04", to: "2026-11-05", days: 2, reason: "Fever", status: "Pending" };
  const away = { ...sick, id: "lv_al", crewId: "crw_al", name: "Away Too", status: "Approved" };

  it("approve offers eligible drivers with their bus or Spare, warns about the bus left without a driver, and writes the cover", async () => {
    seed({ tr_crew: drivers, tr_buses: buses, tr_crew_leaves: [sick, away] });
    const { user } = renderUI(<LeavesPanel />);
    expect(screen.getByText("Driver · BUS-10")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const d = dialog("Approve leave");
    const pick = field("Replacement driver (optional)", d) as unknown as HTMLSelectElement;
    expect([...pick.options].map((o) => o.text)).toEqual(["No replacement", "Suresh · Spare", "Ravi · Bus 7"]);
    await user.selectOptions(pick, "crw_rv");
    expect(within(d).getByText("Bus 7 will have no driver on these days.")).toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: "Approve" }));
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Approved", decidedBy: "admin_uid" });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ busId: "bus_10", bus: "BUS-10", role: "driver", coverCrewId: "crw_rv", coverPrevBusId: "bus_07", status: "scheduled" });
  });

  it("an approved leave shows its replacement and can change or remove it", async () => {
    const cover = { id: "cov_lv_td", leaveId: "lv_td", busId: "bus_10", bus: "BUS-10", role: "driver", absentCrewId: "crw_td", absentName: "Test Driver", coverCrewId: "crw_sp", coverName: "Suresh",
      coverPrevBusId: "", from: "2026-11-04", to: "2026-11-05", status: "scheduled", createdAt: "2026-11-03T05:00:00.000Z", createdBy: "admin_uid" };
    seed({ tr_crew: drivers, tr_buses: buses, tr_crew_leaves: [{ ...sick, status: "Approved" }], tr_covers: [cover] });
    const { user } = renderUI(<LeavesPanel />);
    await user.click(screen.getByRole("tab", { name: /^Approved/ }));
    expect(screen.getByText("Replacement: Suresh")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change replacement" }));
    const d = dialog("Change replacement");
    await user.selectOptions(field("Replacement driver", d), "crw_rv");
    await user.click(within(d).getByRole("button", { name: "Save" }));
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ coverCrewId: "crw_rv", coverName: "Ravi", status: "scheduled", createdAt: cover.createdAt });
    expect(await screen.findByText("Replacement saved")).toBeInTheDocument();
    seed({ tr_covers: [{ ...getRow<Record<string, unknown>>("tr_covers", "cov_lv_td")!, id: "cov_lv_td" }] });
    await user.click(await screen.findByRole("button", { name: "Remove replacement" }));
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ status: "cancelled" });
    expect(await screen.findByText("Replacement removed")).toBeInTheDocument();
  });

  it("an approved leave without a replacement offers Assign; reopening cancels a replacement", async () => {
    seed({ tr_crew: drivers, tr_buses: buses, tr_crew_leaves: [{ ...sick, status: "Approved" }] });
    const { user } = renderUI(<LeavesPanel />);
    await user.click(screen.getByRole("tab", { name: /^Approved/ }));
    await user.click(screen.getByRole("button", { name: "Assign replacement" }));
    const d = dialog("Assign replacement");
    await user.click(within(d).getByRole("button", { name: "Save" }));
    expect(within(d).getByText("Pick a replacement")).toBeInTheDocument();
    await user.selectOptions(field("Replacement driver", d), "crw_sp");
    await user.click(within(d).getByRole("button", { name: "Save" }));
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ coverCrewId: "crw_sp", coverPrevBusId: "", status: "scheduled" });
    seed({ tr_covers: [{ ...getRow<Record<string, unknown>>("tr_covers", "cov_lv_td")!, id: "cov_lv_td" }] });
    expect(await screen.findByText("Replacement: Suresh")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Pending" });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ status: "cancelled" });
  });
});
