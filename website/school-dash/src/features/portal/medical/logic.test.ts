import { describe, expect, it } from "vitest";
import {
  actionNoteError, decisionPatch, excusedLabel, isMedicalLeave, medicalSlips, overlayDoc, pendingStudents, queues, rangeLabel, slipDays, slipFile, studentTotals, toSlip, type LeaveDoc,
} from "./logic";

const leave = (id: string, extra: Partial<LeaveDoc> = {}): LeaveDoc => ({
  id, studentId: "stu_1", classId: "cls_10B", name: "Aarav Mehta", from: "2026-11-18", to: "2026-11-20", reason: "Viral fever", type: "Medical Leave", cat: "medical",
  by: "Mr Mehta (Father)", status: "Pending", appliedOn: "2026-11-21", ...extra,
});

describe("medical slips", () => {
  it("recognises medical requests by cat or type", () => {
    expect(isMedicalLeave({ cat: "medical" })).toBe(true);
    expect(isMedicalLeave({ type: "Medical Leave" })).toBe(true);
    expect(isMedicalLeave({ cat: "leave", type: "Family Event" })).toBe(false);
  });
  it("counts days from `days`, else the date range inclusive, else 1", () => {
    expect(slipDays({ days: 4, from: "2026-11-18" })).toBe(4);
    expect(slipDays({ from: "2026-11-18", to: "2026-11-20" })).toBe(3);
    expect(slipDays({ from: "2026-11-30", to: "2026-12-02" })).toBe(3);
    expect(slipDays({ from: "" })).toBe(1);
  });
  it("finds the file in attachment, attachments or the parent app's attachmentName", () => {
    expect(slipFile({ attachment: { name: "cert.pdf", url: "https://files.test/cert.pdf" } })).toEqual({ name: "cert.pdf", url: "https://files.test/cert.pdf", contentType: "application/pdf" });
    expect(slipFile({ attachments: [{ name: "x.jpg", url: "https://files.test/x.jpg", contentType: "image/jpeg" }] })).toEqual({ name: "x.jpg", url: "https://files.test/x.jpg", contentType: "image/jpeg" });
    expect(slipFile({ attachmentName: "scan.png" })).toEqual({ name: "scan.png", contentType: "image/png" });
    expect(slipFile({ attachment: "https://files.test/a%20b.pdf?token=1" })).toEqual({ name: "a b.pdf", url: "https://files.test/a%20b.pdf?token=1", contentType: "application/pdf" });
    expect(slipFile({ attachment: { name: "evil", url: "javascript:alert(1)" } })).toEqual({ name: "evil", url: undefined, contentType: "" });
    expect(slipFile({})).toBeNull();
    // the parent app's upload (Storage leave-slips) wins over the name-only field it also writes
    expect(slipFile({ attachmentName: "slip.jpg", attachment: { name: "slip.jpg", url: "https://files.test/s.jpg", path: "schools/s/leave-slips/cls_10B/stu_1/1_slip.jpg", type: "image/jpeg", size: 9 } }))
      .toEqual({ name: "slip.jpg", url: "https://files.test/s.jpg", path: "schools/s/leave-slips/cls_10B/stu_1/1_slip.jpg", contentType: "image/jpeg" });
  });
  it("says what approving did to the registers", () => {
    expect(excusedLabel(toSlip(leave("a", { status: "Approved", excusedMarks: 3 })))).toBe("3 absence entries marked Excused");
    expect(excusedLabel(toSlip(leave("a", { status: "Approved", excusedMarks: 1 })))).toBe("1 absence entry marked Excused");
    expect(excusedLabel(toSlip(leave("a", { status: "Approved", excusedMarks: 0 })))).toBe("No absences were marked on these dates");
    expect(excusedLabel(toSlip(leave("a", { status: "Approved" })))).toBe("Absences on these dates are being marked Excused");
    expect(excusedLabel(toSlip(leave("a", { excusedMarks: 3 })))).toBe("");
  });
  it("reads the teacher's Clarify overlay only while the request is pending", () => {
    expect(toSlip(leave("a"), { id: "a", status: "Clarify" }).status).toBe("Clarify");
    expect(toSlip(leave("a", { status: "Approved" }), { id: "a", status: "Clarify" }).status).toBe("Approved");
    expect(toSlip(leave("a")).status).toBe("Pending");
    expect(toSlip(leave("a", { reason: "" })).title).toBe("Medical Leave");
  });
  it("keeps the medical requests of the given classes and queues them", () => {
    const rows = [
      leave("m1"), leave("m2", { studentId: "stu_2", appliedOn: "2026-11-19" }), leave("m3", { status: "Approved", decidedAt: "2026-11-22T05:00:00.000Z", days: 2 }),
      leave("m4", { status: "Rejected", decidedAt: "2026-11-23T05:00:00.000Z" }), leave("mc", { studentId: "stu_2" }),
      leave("x1", { cat: "leave", type: "Family Event" }), leave("x2", { classId: "cls_7C" }), leave("x3", { deleted: true }),
    ];
    const slips = medicalSlips(rows, ["cls_10B"], [{ id: "mc", status: "Clarify", teacherId: "stf_1" }, { id: "m1", status: "Clarify", teacherId: "stf_2" }], "stf_1");
    expect(slips.map((s) => s.id).sort()).toEqual(["m1", "m2", "m3", "m4", "mc"]);
    const q = queues(slips);
    expect(q.review.map((s) => s.id)).toEqual(["m2", "m1"]);
    expect(q.clarify.map((s) => s.id)).toEqual(["mc"]);
    expect(q.decided.map((s) => s.id)).toEqual(["m4", "m3"]);
    expect(studentTotals(slips.filter((s) => s.studentId === "stu_1"))).toEqual({ verified: 2, pending: 3, taken: 5 });
    expect([...pendingStudents(slips)].sort()).toEqual(["stu_1", "stu_2"]);
  });
});

describe("decisions", () => {
  it("needs a reason to reject and a question to clarify", () => {
    expect(actionNoteError("approve", "")).toBe("");
    expect(actionNoteError("reject", "  ")).toBe("Give the reason for rejecting (the parent sees it)");
    expect(actionNoteError("clarify", "")).toBe("Write what the parent should clarify");
    expect(actionNoteError("approve", "x".repeat(2001))).toBe("At most 2000 characters");
  });
  it("writes only the decision fields the rules allow; Clarify stays Pending with the question", () => {
    const at = "2026-11-23T06:00:00.000Z";
    expect(decisionPatch("approve", " Get well ", "stf_1", at)).toEqual({ status: "Approved", decisionNote: "Get well", decidedBy: "stf_1", decidedAt: at });
    expect(decisionPatch("reject", "No certificate", "stf_1", at)).toEqual({ status: "Rejected", decisionNote: "No certificate", decidedBy: "stf_1", decidedAt: at });
    expect(decisionPatch("clarify", "Send the doctor's note", "stf_1", at)).toEqual({ status: "Pending", decisionNote: "Send the doctor's note" });
  });
  it("sets the private overlay when asking, and updates it when a clarified slip is decided", () => {
    expect(overlayDoc("clarify", "stf_1")).toEqual({ status: "Clarify", teacherId: "stf_1" });
    expect(overlayDoc("approve", "stf_1")).toBeNull();
    expect(overlayDoc("approve", "stf_1", { id: "a", status: "Clarify" })).toEqual({ status: "Approved", teacherId: "stf_1" });
    expect(overlayDoc("reject", "stf_1", { id: "a", status: "Clarify" })).toEqual({ status: "Rejected", teacherId: "stf_1" });
  });
  it("labels date ranges", () => {
    expect(rangeLabel("2026-11-18", "2026-11-18")).toBe("18 Nov");
    expect(rangeLabel("2026-11-18", "2026-11-20")).toBe("18 – 20 Nov");
    expect(rangeLabel("2026-11-30", "2026-12-02")).toBe("30 Nov – 2 Dec");
  });
});
