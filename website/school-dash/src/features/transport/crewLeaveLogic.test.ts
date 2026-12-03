import { describe, expect, it } from "vitest";
import { busCoverText, coverBody, coverCandidates, coverOf, crewApprovalRow, crewLeaveSubtitle, dayLabel, homeBusId, leaveBusLabel } from "./crewLeaveLogic";
import { busLabel } from "./logic";
import type { Bus, Crew, CrewCover, CrewLeave } from "./types";

const bus = (id: string, number: string, p: Partial<Bus> = {}) => ({ id, number, regNo: "", capacity: 40, routeName: "", stops: [], pickupStart: "", dropStart: "", status: "Active", studentCount: 0, ...p }) as Bus;
const crw = (id: string, name: string, p: Partial<Crew> = {}) => ({ id, name, role: "driver", empId: "", phone: "", email: "", status: "Active", ...p }) as Crew;
const buses = [bus("bus_10", "BUS-10", { driverId: "crw_td" }), bus("bus_07", "7", { driverId: "crw_rv" })];
// the real case: Test Driver of bus_10, Sick leave 4–5 Dec
const leave: CrewLeave = { id: "lv_crw_td_1", crewId: "crw_td", name: "Test Driver", role: "driver", busId: "bus_10", type: "Sick", from: "2026-12-04", to: "2026-12-05", days: 2, reason: "Fever", status: "Pending", appliedAt: "2026-12-03T04:00:00.000Z" };
const crew = [
  crw("crw_td", "Test Driver", { busId: "bus_10", bus: "BUS-10" }),
  crw("crw_rv", "Ravi", { busId: "bus_07", bus: "Bus 7" }),
  crw("crw_sp", "Suresh"),
  crw("crw_off", "Off Duty", { status: "Inactive" }),
  crw("crw_lv", "On Leave Too", { status: "On leave" }),
  crw("crw_al", "Also Away"),
  crw("crw_bz", "Busy Cover"),
  crw("crw_hp", "Helper", { role: "attendant" }),
];
const away: CrewLeave = { ...leave, id: "lv_al", crewId: "crw_al", name: "Also Away", from: "2026-12-05", to: "2026-12-06", status: "Approved" };
const cover = (p: Partial<CrewCover> = {}): CrewCover => ({ id: "cov_x", leaveId: "x", busId: "bus_03", bus: "Bus 3", role: "driver", absentCrewId: "crw_q", absentName: "Q", coverCrewId: "crw_bz", coverName: "Busy Cover",
  coverPrevBusId: "", from: "2026-12-03", to: "2026-12-04", status: "scheduled", ...p });

describe("bus labels", () => {
  it("never renders 'Bus BUS-10'", () => {
    expect(busLabel({ number: "BUS-10" })).toBe("BUS-10");
    expect(busLabel({ number: "14" })).toBe("Bus 14");
    expect(leaveBusLabel(leave, crew, buses)).toBe("BUS-10");
    expect(crewLeaveSubtitle(leave, crew, buses)).toBe("Driver · BUS-10");
    expect(crewLeaveSubtitle({ ...leave, role: "attendant" }, crew, buses)).toBe("Bus helper · BUS-10");
    expect(dayLabel("2026-12-05")).toBe("5 Dec");
  });
});

describe("replacement candidates", () => {
  it("same role, Active, not the absent person, not on overlapping approved leave, not covering overlapping dates", () => {
    const got = coverCandidates(leave, crew, [leave, away], [cover()], buses);
    expect(got.map((c) => c.crew.id)).toEqual(["crw_sp", "crw_rv"]);
    expect(got[0]).toMatchObject({ current: "Spare", warning: "" });
    expect(got[1]).toMatchObject({ current: "Bus 7", warning: "Bus 7 will have no driver on these days." });
  });

  it("non-overlapping leave and covers, pending leave and the leave's own cover do not exclude", () => {
    const got = coverCandidates(leave, crew, [{ ...away, from: "2026-12-08", to: "2026-12-09" }, { ...away, id: "lv_p", crewId: "crw_sp", status: "Pending" }],
      [cover({ from: "2026-12-01", to: "2026-12-03" }), cover({ id: `cov_${leave.id}`, leaveId: leave.id, coverCrewId: "crw_rv" }), cover({ coverCrewId: "crw_sp", status: "cancelled" })], buses);
    expect(got.map((c) => c.crew.id).sort()).toEqual(["crw_al", "crw_bz", "crw_rv", "crw_sp"]);
  });

  it("helpers for a helper's leave; a crew member covering now shows their own bus", () => {
    expect(coverCandidates({ ...leave, role: "attendant", crewId: "crw_x" }, crew, [], [], buses).map((c) => c.crew.id)).toEqual(["crw_hp"]);
    const covering = crw("crw_rv", "Ravi", { busId: "bus_03", coverFor: "crw_q" });
    const active = cover({ coverCrewId: "crw_rv", status: "active", coverPrevBusId: "bus_07" });
    expect(homeBusId(covering, [active])).toBe("bus_07");
    expect(coverCandidates({ ...leave, from: "2026-12-10", to: "2026-12-10" }, [covering], [], [active], buses)[0]).toMatchObject({ current: "Bus 7" });
  });
});

describe("cover doc and display", () => {
  it("coverBody follows contract 14.12", () => {
    const b = coverBody(leave, crew[1]!, { crew, buses, covers: [] }, "admin_uid", "2026-12-03T10:00:00.000Z");
    expect(b).toEqual({ leaveId: leave.id, busId: "bus_10", bus: "BUS-10", role: "driver", absentCrewId: "crw_td", absentName: "Test Driver", coverCrewId: "crw_rv", coverName: "Ravi",
      coverPrevBusId: "bus_07", from: "2026-12-04", to: "2026-12-05", status: "scheduled", createdAt: "2026-12-03T10:00:00.000Z", createdBy: "admin_uid", updatedAt: "2026-12-03T10:00:00.000Z", updatedBy: "admin_uid" });
    const again = coverBody(leave, crew[2]!, { crew, buses, covers: [{ ...cover(), id: `cov_${leave.id}`, createdAt: "first", createdBy: "u0" }] }, "admin_uid");
    expect(again).toMatchObject({ coverCrewId: "crw_sp", coverPrevBusId: "", createdAt: "first", createdBy: "u0" });
  });

  it("only standing covers count; the bus shows an active cover", () => {
    const c = cover({ id: `cov_${leave.id}`, leaveId: leave.id, busId: "bus_10", coverName: "Ravi", absentName: "Test Driver", to: "2026-12-05" });
    expect(coverOf([c], leave.id)).toBe(c);
    expect(coverOf([{ ...c, status: "cancelled" }], leave.id)).toBeUndefined();
    expect(busCoverText("bus_10", "driver", [c])).toBe("");
    expect(busCoverText("bus_10", "driver", [{ ...c, status: "active" }])).toBe("Ravi, covering for Test Driver until 5 Dec");
    expect(busCoverText("bus_10", "attendant", [{ ...c, status: "active" }])).toBe("");
  });

  it("the Approvals row of a crew leave", () => {
    expect(crewApprovalRow(leave, crew, buses)).toMatchObject({ id: `crl_${leave.id}`, requester: "Test Driver", kind: "leave", dept: "Transport", title: "Transport leave · Sick",
      detail: "Driver · BUS-10 · 2 days · 2026-12-04 to 2026-12-05", remark: "Fever", status: "pending", source: "tr_crew_leaves", sourceId: leave.id, submitted: leave.appliedAt });
    expect(crewApprovalRow({ ...leave, status: "Rejected", decisionNote: "No cover" }, crew, buses)).toMatchObject({ status: "rejected", reason: "No cover" });
  });
});
