import { describe, expect, it } from "vitest";
import { ADMIN_UID } from "@/test/render";
import { StaffLeavesPanel } from "./StaffLeavesPanel";
import { dialog, failNextWrite, field, fieldError, getRow, renderUI, screen, seed, waitForWrites, within, writes } from "./staffTestUtils";

const staff = [{ id: "stf_025", name: "Mrs. Anita Sharma", department: "Mathematics" }];
const pending = { id: "lvA1", staffId: "stf_025", type: "Casual Leave", from: "2026-11-02", to: "2026-11-03", days: 2, reason: "Family function", status: "Pending", createdAt: "2026-10-30T09:15:00.000Z" };

describe("Staff leave decisions", () => {
  it("backfills the approvals mirror of a pending leave (contract 9)", async () => {
    seed({ staff, staff_leaves: [pending] });
    renderUI(<StaffLeavesPanel staff={staff} />);
    await waitForWrites(1);
    expect(getRow("approvals", "lv_lvA1")).toMatchObject({ kind: "leave", source: "staff_leaves", sourceId: "lvA1", status: "pending", requester: "Mrs. Anita Sharma" });
  });

  it("Approve updates the leave and its mirror", async () => {
    seed({ staff, staff_leaves: [pending], approvals: [{ id: "lv_lvA1", kind: "leave", source: "staff_leaves", sourceId: "lvA1", status: "pending" }] });
    const { user } = renderUI(<StaffLeavesPanel staff={staff} />);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(getRow("staff_leaves", "lvA1")).toMatchObject({ status: "Approved", decidedBy: "admin_uid", decisionNote: "" });
    expect(String(getRow<{ decidedAt: string }>("staff_leaves", "lvA1")?.decidedAt)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(getRow("approvals", "lv_lvA1")).toMatchObject({ status: "approved" });
    expect(await screen.findByText("Leave approved")).toBeInTheDocument();
  });

  it("Reject needs a reason of 5+ characters and writes nothing until then", async () => {
    seed({ staff, staff_leaves: [pending], approvals: [{ id: "lv_lvA1", kind: "leave", source: "staff_leaves", sourceId: "lvA1", status: "pending" }] });
    const { user } = renderUI(<StaffLeavesPanel staff={staff} />);
    await user.click(screen.getByRole("button", { name: "Reject" }));
    const dlg = dialog("Reject leave request");
    await user.type(field("Reason for rejection", dlg), "no");
    await user.click(within(dlg).getByRole("button", { name: "Reject" }));
    expect(fieldError("Reason for rejection", dlg)).toBe("Please enter at least 5 characters.");
    expect(writes).toHaveLength(0);
    await user.type(field("Reason for rejection", dlg), "t during exams");
    await user.click(within(dlg).getByRole("button", { name: "Reject" }));
    expect(getRow("staff_leaves", "lvA1")).toMatchObject({ status: "Rejected", decisionNote: "not during exams" });
    expect(getRow("approvals", "lv_lvA1")).toMatchObject({ status: "rejected", reason: "not during exams" });
  });

  it("creates the mirror when deciding a leave that has none", async () => {
    seed({ staff, staff_leaves: [{ ...pending, status: "Approved" }] });
    const { user } = renderUI(<StaffLeavesPanel staff={staff} />);
    await user.click(screen.getByRole("tab", { name: /Approved/ }));
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(getRow("staff_leaves", "lvA1")).toMatchObject({ status: "Pending", decidedBy: "", decidedAt: "" });
    expect(getRow("approvals", "lv_lvA1")).toMatchObject({ status: "pending", source: "staff_leaves" });
  });

  it("shows an error toast when the write is refused", async () => {
    seed({ staff, staff_leaves: [pending], approvals: [{ id: "lv_lvA1", kind: "leave", source: "staff_leaves", sourceId: "lvA1", status: "pending" }] });
    const { user } = renderUI(<StaffLeavesPanel staff={staff} />);
    failNextWrite();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Could not save the decision")).toBeInTheDocument();
    expect(getRow("staff_leaves", "lvA1")).toMatchObject({ status: "Pending" });
  });
});

describe("Transport crew leave in Staff & HR (contract 14.5 / 14.12)", () => {
  const crew = [
    { id: "crw_td", name: "Test Driver", role: "driver", status: "Active", busId: "bus_10", bus: "BUS-10" },
    { id: "crw_sp", name: "Suresh", role: "driver", status: "Active" },
  ];
  const buses = [{ id: "bus_10", number: "BUS-10", driverId: "crw_td", driver: "Test Driver" }];
  // the admin's real example: a Sick leave for 4–5 Dec from Test Driver on bus_10
  const sick = { id: "lv_td", crewId: "crw_td", name: "Test Driver", role: "driver", busId: "bus_10", type: "Sick", from: "2099-12-04", to: "2099-12-05", days: 2, reason: "Fever", status: "Pending" };

  it("lists the driver's pending request next to staff leave, labelled as transport leave", () => {
    seed({ staff, staff_leaves: [pending], approvals: [{ id: "lv_lvA1", kind: "leave", source: "staff_leaves", sourceId: "lvA1", status: "pending" }], tr_crew: crew, tr_buses: buses, tr_crew_leaves: [sick] });
    renderUI(<StaffLeavesPanel staff={staff} />);
    expect(screen.getByRole("tab", { name: /Pending.*2/ })).toBeInTheDocument();
    expect(screen.getByText("Test Driver")).toBeInTheDocument();
    expect(screen.getByText("Transport")).toBeInTheDocument();
    expect(screen.getByText("Driver · BUS-10")).toBeInTheDocument();
    expect(screen.getByText("Mrs. Anita Sharma")).toBeInTheDocument();
  });

  it("approves through the shared crew decision, with a replacement driver; no approvals mirror is written", async () => {
    seed({ staff, tr_crew: crew, tr_buses: buses, tr_crew_leaves: [sick] });
    const { user } = renderUI(<StaffLeavesPanel staff={staff} />);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const d = dialog("Approve leave");
    await user.selectOptions(field("Replacement driver (optional)", d), "crw_sp");
    await user.click(within(d).getByRole("button", { name: "Approve" }));
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Approved", decidedBy: ADMIN_UID });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ coverCrewId: "crw_sp", busId: "bus_10", status: "scheduled" });
    expect(writes.filter((w) => w.coll === "approvals")).toHaveLength(0);
  });

  it("rejects with a reason the crew member sees", async () => {
    seed({ staff, tr_crew: crew, tr_buses: buses, tr_crew_leaves: [sick] });
    const { user } = renderUI(<StaffLeavesPanel staff={staff} />);
    await user.click(screen.getByRole("button", { name: "Reject" }));
    const d = dialog("Reject leave");
    await user.type(field("Reason for rejection", d), "No spare driver");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Rejected", decisionNote: "No spare driver" });
  });
});

