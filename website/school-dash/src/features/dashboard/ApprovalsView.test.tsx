import { describe, expect, it } from "vitest";
import { ApprovalsView } from "./ApprovalsView";
import { ADMIN_UID, dialog, failNextWrite, field, fieldError, getRow, renderUI, screen, seed, within, writes, writesTo } from "@/test/render";

const leave = { id: "lv1", staffId: "stf_025", type: "Casual Leave", from: "2026-11-10", to: "2026-11-11", days: 2, reason: "Family function", status: "Pending" };
// the mirror row (contract 9): id lv_{leaveId}, kind leave, source staff_leaves, status pending
const mirror = { id: "lv_lv1", requester: "Mrs. Anita Sharma", ref: "LV-LV1", kind: "leave", dept: "Mathematics", title: "Casual Leave", detail: "2 days · 2026-11-10 to 2026-11-11",
  remark: "Family function", submitted: "2026-11-02T09:00:00", urgency: "Standard", tone: "neutral", status: "pending", source: "staff_leaves", sourceId: "lv1" };
const reg = { id: "ap_reg", requester: "Accounts", ref: "AR-1", kind: "attendance", dept: "Accounts", title: "Missed punch", detail: "Morning check-in", remark: "—",
  submitted: "2026-11-02T09:00:00", urgency: "High", tone: "warning", status: "pending" };

function setup(extra: Record<string, Record<string, unknown>[]> = {}) {
  seed({ staff: [{ id: "stf_025", name: "Mrs. Anita Sharma", department: "Mathematics", status: "Active" }], staff_leaves: [leave], approvals: [mirror, reg], ...extra });
  return renderUI(<ApprovalsView />);
}
const rowOf = (text: string) => screen.getAllByText(text).map((e) => e.closest("[data-request]")).find(Boolean) as HTMLElement;

describe("Approvals: deciding a staff leave mirror", () => {
  it("Authorize updates the leave (Approved, decidedBy, decidedAt) and then the mirror row", async () => {
    const { user } = setup();
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Authorize" }));
    expect(await screen.findByText("Request approved")).toBeInTheDocument();
    const l = getRow<Record<string, unknown>>("staff_leaves", "lv1")!;
    expect(l).toMatchObject({ status: "Approved", decidedBy: ADMIN_UID, decisionNote: "", updatedBy: ADMIN_UID });
    expect(String(l.decidedAt)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(getRow("approvals", "lv_lv1")).toMatchObject({ status: "approved", reason: "" });
    // source first, then the mirror
    expect(writes.map((w) => `${w.coll}/${w.id}`)).toEqual(["staff_leaves/lv1", "approvals/lv_lv1"]);
  });

  it("Reject needs a reason of at least 5 characters and writes nothing until then", async () => {
    const { user } = setup();
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Reject" }));
    const d = dialog("Reject request");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(fieldError("Reason for rejection", d)).toBe("Please enter at least 5 characters.");
    await user.type(field("Reason for rejection", d), "  no ");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(fieldError("Reason for rejection", d)).toBe("Please enter at least 5 characters.");
    expect(writes).toHaveLength(0);
  });

  it("a valid rejection stores the reason on the leave (decisionNote) and on the mirror", async () => {
    const { user } = setup();
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Reject" }));
    const d = dialog("Reject request");
    await user.type(field("Reason for rejection", d), "  Exam week, please reschedule  ");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(await screen.findByText("Request rejected")).toBeInTheDocument();
    expect(getRow("staff_leaves", "lv1")).toMatchObject({ status: "Rejected", decisionNote: "Exam week, please reschedule", decidedBy: ADMIN_UID });
    expect(getRow("approvals", "lv_lv1")).toMatchObject({ status: "rejected", reason: "Exam week, please reschedule" });
    expect(screen.queryByRole("dialog", { name: "Reject request" })).not.toBeInTheDocument();
  });

  it("a refused leave write leaves the approval pending and keeps the reject dialog open", async () => {
    const { user } = setup();
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Reject" }));
    const d = dialog("Reject request");
    await user.type(field("Reason for rejection", d), "Not this week");
    failNextWrite(new Error("Firebase: Missing or insufficient permissions."));
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(await screen.findByText("1 request could not be rejected: Missing or insufficient permissions.")).toBeInTheDocument();
    expect(getRow("staff_leaves", "lv1")).toMatchObject({ status: "Pending" });
    expect(getRow("approvals", "lv_lv1")).toMatchObject({ status: "pending" });
    expect(writes).toHaveLength(0);
    expect(dialog("Reject request")).toBeInTheDocument();
  });

  it("a leave the teacher already withdrew is not recreated; only the approval is decided", async () => {
    seed({ staff: [], approvals: [mirror] });
    const { user } = renderUI(<ApprovalsView />);
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Authorize" }));
    expect(await screen.findByText("Request approved")).toBeInTheDocument();
    expect(writesTo("staff_leaves")).toHaveLength(0);
    expect(getRow("approvals", "lv_lv1")).toMatchObject({ status: "approved" });
  });

  it("a non-mirror approval only updates itself; Reopen moves a decided leave back to Pending", async () => {
    const { user } = setup();
    await user.click(within(rowOf("Accounts")).getByRole("button", { name: "Authorize" }));
    expect(await screen.findByText("Request approved")).toBeInTheDocument();
    expect(writes.map((w) => w.coll)).toEqual(["approvals"]);
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Authorize" }));
    await user.click(within(screen.getByRole("group", { name: "Status" })).getByRole("button", { name: /^Authorized/ }));
    await user.click(within(rowOf("Mrs. Anita Sharma")).getByRole("button", { name: "Reopen" }));
    expect(await screen.findByText("Request moved back to pending")).toBeInTheDocument();
    expect(getRow("staff_leaves", "lv1")).toMatchObject({ status: "Pending", decidedBy: "", decidedAt: "", decisionNote: "" });
    expect(getRow("approvals", "lv_lv1")).toMatchObject({ status: "pending", reason: "", decidedAt: "" });
  });
});

describe("Approvals: batch and clarification", () => {
  it("batch reject applies the same reason to every selected row", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("checkbox", { name: /select all/i }));
    await user.click(screen.getByRole("button", { name: /Batch Reject/ }));
    const d = dialog("Batch reject requests");
    await user.type(field("Reason for rejection", d), "Budget freeze");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(await screen.findByText("2 requests rejected")).toBeInTheDocument();
    expect(getRow("approvals", "ap_reg")).toMatchObject({ status: "rejected", reason: "Budget freeze" });
    expect(getRow("staff_leaves", "lv1")).toMatchObject({ status: "Rejected", decisionNote: "Budget freeze" });
  });

  it("clarification needs 5 characters before it can be sent", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("checkbox", { name: /select all/i }));
    await user.click(screen.getByRole("button", { name: /Request Clarification/ }));
    const d = dialog("Request clarification");
    const send = within(d).getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    await user.type(field("Message to requester(s)", d), "abc");
    expect(send).toBeDisabled();
    await user.type(field("Message to requester(s)", d), "de");
    await user.click(send);
    expect(await screen.findByText("Clarification request sent")).toBeInTheDocument();
    expect(getRow("approvals", "ap_reg")).toMatchObject({ clarification: "abcde", status: "pending" });
    expect(writesTo("notifications")[0]?.data).toMatchObject({ category: "approvals", href: "/approvals", read: false });
  });
});

describe("Approvals: transport crew leave (read from tr_crew_leaves, contract 14.12)", () => {
  const crewSeed = {
    tr_crew: [{ id: "crw_td", name: "Test Driver", role: "driver", status: "Active", busId: "bus_10", bus: "BUS-10" }, { id: "crw_sp", name: "Suresh", role: "driver", status: "Active" }],
    tr_buses: [{ id: "bus_10", number: "BUS-10", driverId: "crw_td", driver: "Test Driver" }],
    tr_crew_leaves: [{ id: "lv_td", crewId: "crw_td", name: "Test Driver", role: "driver", busId: "bus_10", type: "Sick", from: "2099-12-04", to: "2099-12-05", days: 2, reason: "Fever",
      status: "Pending", appliedAt: "2099-12-03T04:00:00.000Z" }],
  };

  it("shows the driver's request labelled as transport leave and counts it as pending", () => {
    setup(crewSeed);
    const row = rowOf("Test Driver");
    expect(within(row).getByText("Transport leave · Sick")).toBeInTheDocument();
    expect(within(row).getByText("Driver · BUS-10 · 2 days · 2099-12-04 to 2099-12-05")).toBeInTheDocument();
    // DashHeader counter + the All tab: staff leave mirror, fee, crew leave
    expect(screen.getByText("3 Pending")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /All Approvals.*3/ })).toBeInTheDocument();
  });

  it("Authorize opens the crew approval with the replacement picker and writes through the shared decision", async () => {
    const { user } = setup(crewSeed);
    await user.click(within(rowOf("Test Driver")).getByRole("button", { name: "Authorize" }));
    const d = dialog("Approve leave");
    await user.selectOptions(field("Replacement driver (optional)", d), "crw_sp");
    await user.click(within(d).getByRole("button", { name: "Approve" }));
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Approved", decidedBy: ADMIN_UID });
    expect(getRow("tr_covers", "cov_lv_td")).toMatchObject({ coverCrewId: "crw_sp", status: "scheduled" });
    expect(writesTo("approvals")).toHaveLength(0);
  });

  it("Reject stores the reason on the crew leave; Reopen clears the decision", async () => {
    const { user } = setup(crewSeed);
    await user.click(within(rowOf("Test Driver")).getByRole("button", { name: "Reject" }));
    const d = dialog("Reject request");
    await user.type(field("Reason for rejection", d), "No spare driver");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(getRow("tr_crew_leaves", "lv_td")).toMatchObject({ status: "Rejected", decisionNote: "No spare driver" });
    expect(writesTo("approvals")).toHaveLength(0);
    await user.click(within(screen.getByRole("group", { name: "Status" })).getByRole("button", { name: /^Rejected/ }));
    await user.click(within(rowOf("Test Driver")).getByRole("button", { name: "Reopen" }));
    const l = getRow<Record<string, unknown>>("tr_crew_leaves", "lv_td")!;
    expect(l.status).toBe("Pending");
    expect(l).not.toHaveProperty("decidedBy");
  });
});


describe("Approvals inbox", () => {
  it("puts urgent requests first, shows how long each has waited, and finds a request by search", async () => {
    const { user } = setup();
    const items = within(screen.getByRole("list", { name: "Requests" })).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-request"))).toEqual(["ap_reg", "lv_lv1"]);
    expect(items[0]).toHaveTextContent(/waiting \d+ (min|h|days?)/);
    expect(screen.getByLabelText("Inbox summary")).toHaveTextContent("Waiting for you2");
    expect(screen.getByLabelText("Inbox summary")).toHaveTextContent("Urgent1");
    await user.type(screen.getByLabelText("Search requests"), "casual");
    expect(within(screen.getByRole("list", { name: "Requests" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("asks one requester for clarification from the request itself", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Ask Accounts for clarification" }));
    const d = dialog("Request clarification");
    await user.type(field("Message to requester(s)", d), "Which day?");
    await user.click(within(d).getByRole("button", { name: "Send request" }));
    expect(getRow("approvals", "ap_reg")).toMatchObject({ clarification: "Which day?" });
    expect(getRow("approvals", "lv_lv1")).not.toHaveProperty("clarification");
  });

  it("omits Fee Concessions and PO & Purchase tabs and hides legacy fee/po rows", () => {
    setup({
      approvals: [
        mirror,
        { id: "ap_fee_old", requester: "Parent", ref: "FC-9", kind: "fee", dept: "Fees", title: "Fee concession", detail: "Old", remark: "—", submitted: "2026-11-02T09:00:00", urgency: "Standard", tone: "neutral", status: "pending" },
        { id: "ap_po_old", requester: "Lab", ref: "PO-9", kind: "po", dept: "Purchase", title: "Purchase order", detail: "Old", remark: "—", submitted: "2026-11-02T09:00:00", urgency: "Standard", tone: "neutral", status: "pending" },
      ],
    });
    expect(screen.queryByRole("tab", { name: /Fee Concessions/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /PO & Purchase/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Fee concession")).not.toBeInTheDocument();
    expect(screen.queryByText("Purchase order")).not.toBeInTheDocument();
  });
});

describe("Approvals: marks unlock requests and gate passes (contract 20)", () => {
  it("lists unlock requests, opens duration dialog on Authorize, and takes back unlock on Reopen", async () => {
    const { user } = setup({
      exm_papers: [{ id: "p1", cycleId: "c1", subject: "Maths", grade: "10" }],
      exm_unlock_requests: [{
        id: "ul_p1_cls_10A_stf_025", staffId: "stf_025", teacherId: "stf_025", cycleId: "c1", paperId: "p1", classId: "cls_10A",
        classLabel: "10-A", subject: "Maths", examTitle: "Term 1", reason: "Was on medical leave", status: "Pending", at: "2026-12-12T09:00:00.000Z",
      }],
    });
    const row = rowOf("Marks entry unlock · Maths");
    expect(within(row).getByText(/Term 1 · Class 10-A/)).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Authorize" }));
    const d = dialog("Unlock marks entry");
    await user.selectOptions(field("Open marks entry for", d), "72");
    await user.type(field("Note (optional)", d), "Submit before Monday");
    await user.click(within(d).getByRole("button", { name: "Unlock" }));
    expect(await screen.findByText("Marks entry unlocked for the teacher")).toBeInTheDocument();
    expect(getRow("exm_unlock_requests", "ul_p1_cls_10A_stf_025")).toMatchObject({ status: "Approved", decisionNote: "Submit before Monday" });
    expect(writesTo("approvals")).toHaveLength(0);
    await user.click(within(screen.getByRole("group", { name: "Status" })).getByRole("button", { name: /^Authorized/ }));
    await user.click(within(rowOf("Marks entry unlock · Maths")).getByRole("button", { name: "Reopen" }));
    expect(getRow("exm_unlock_requests", "ul_p1_cls_10A_stf_025")).toMatchObject({ status: "Pending", unlockUntil: "" });
  });

  it("lists student and staff gate passes, decides them directly, and never writes approvals", async () => {
    const { user } = setup({
      gate_passes: [
        { id: "gp_1", kind: "student", studentId: "stu_1", classId: "cls_10A", classLabel: "10-A", parentUid: "p1", name: "Asha", date: "2026-12-14", time: "11:30", reason: "Dentist", pickup: "Father", status: "Pending", at: "2026-12-12T09:00:00.000Z" },
        { id: "gp_2", kind: "staff", staffId: "stf_025", name: "Mrs. Anita Sharma", date: "2026-12-14", time: "13:00", returnTime: "14:00", reason: "Bank work", status: "Pending", at: "2026-12-12T09:10:00.000Z" },
      ],
    });
    const stuRow = rowOf("Asha");
    expect(within(stuRow).getByText("Gate pass · Student")).toBeInTheDocument();
    await user.click(within(stuRow).getByRole("button", { name: "Authorize" }));
    expect(await screen.findByText("Request approved")).toBeInTheDocument();
    expect(getRow("gate_passes", "gp_1")).toMatchObject({ status: "Approved", decidedBy: ADMIN_UID });
    await user.click(within(rowOf("Gate pass · Staff")).getByRole("button", { name: "Reject" }));
    const d = dialog("Reject request");
    await user.type(field("Reason for rejection", d), "Invigilation duty");
    await user.click(within(d).getByRole("button", { name: "Reject" }));
    expect(getRow("gate_passes", "gp_2")).toMatchObject({ status: "Rejected", decisionNote: "Invigilation duty" });
    expect(writesTo("approvals")).toHaveLength(0);
  });
});
