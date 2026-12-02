import { describe, expect, it } from "vitest";
import {
  OTHER, askAgainPatch, dateLabel, docState, docSummary, emptyRequest, openByStudent, ownRequests, receivedPatch, requestDoc, sortRequests, titleOf, uploadedFiles, validateAskAgain,
  validateRequest, vaultDoc, type DocRequest,
} from "./logic";

const today = "2026-11-23";
const req = (id: string, extra: Partial<DocRequest> = {}): DocRequest => ({
  id, studentId: "stu_1", doc: "Birth Certificate", due: "2026-11-30", priority: "Normal", note: "", notify: false, status: "pending", createdAt: "2026-11-20T05:00:00.000Z", teacherId: "stf_1", ...extra,
});

describe("request states", () => {
  const rows = [
    req("a"), req("b", { due: "2026-11-20", priority: "Urgent" }), req("c", { status: "received", receivedAt: "2026-11-22T05:00:00.000Z" }),
    req("d", { studentId: "stu_2", doc: "Aadhaar Card Copy", due: "2026-11-25" }), req("e", { teacherId: "stf_2" }),
  ];
  it("is pending, overdue after its due day, or received", () => {
    expect(docState(rows[0]!, today)).toBe("pending");
    expect(docState(rows[1]!, today)).toBe("overdue");
    expect(docState(req("x", { due: today }), today)).toBe("pending");
    expect(docState(rows[2]!, today)).toBe("received");
  });
  it("keeps the teacher's own, sorts open by due day and received newest first, and counts", () => {
    const mine = ownRequests(rows, "stf_1");
    expect(mine.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    const { open, done } = sortRequests(mine);
    expect(open.map((r) => r.id)).toEqual(["b", "d", "a"]);
    expect(done.map((r) => r.id)).toEqual(["c"]);
    expect(docSummary(mine, today)).toEqual({ pending: 3, overdue: 1, uploaded: 0, received: 1, urgent: 1 });
    expect([...openByStudent(mine)]).toEqual([["stu_1", 2], ["stu_2", 1]]);
  });
});

describe("the request form", () => {
  it("defaults to the first document due in a week", () => {
    expect(emptyRequest("stu_1", today)).toEqual({ studentId: "stu_1", doc: "Aadhaar Card Copy", other: "", due: "2026-11-30", priority: "Normal", note: "", notify: true });
  });
  it("validates the student, a named other document, duplicates, the due date and the note", () => {
    const d = emptyRequest("stu_1", today);
    expect(validateRequest(d, today)).toEqual({});
    expect(validateRequest({ ...d, studentId: "" }, today)).toEqual({ studentId: "Pick a student" });
    expect(validateRequest({ ...d, doc: OTHER }, today)).toEqual({ other: "Name the document" });
    expect(validateRequest({ ...d, doc: "Birth Certificate" }, today, [req("a")])).toEqual({ other: "This document is already requested" });
    expect(validateRequest({ ...d, doc: "Birth Certificate" }, today, [req("a", { status: "received" })])).toEqual({});
    expect(validateRequest({ ...d, due: "2026-11-22" }, today)).toEqual({ due: "The due date is in the past" });
    expect(validateRequest({ ...d, due: "2028-01-01" }, today)).toEqual({ due: "Pick a date within a year" });
    expect(validateRequest({ ...d, due: "" }, today)).toEqual({ due: "Pick a due date" });
    expect(validateRequest({ ...d, note: "x".repeat(301) }, today)).toEqual({ note: "At most 300 characters" });
    expect(titleOf({ doc: OTHER, other: "  Bonafide letter " })).toBe("Bonafide letter");
  });
  it("writes the app's cl_doc_requests shape, then the received patch and the vault entry", () => {
    const now = new Date("2026-11-23T06:00:00.000Z");
    expect(requestDoc({ ...emptyRequest("stu_1", today), priority: "Urgent", note: " Scan both sides " }, "stf_1", now)).toEqual({
      studentId: "stu_1", doc: "Aadhaar Card Copy", due: "2026-11-30", priority: "Urgent", note: "Scan both sides", notify: true, status: "pending",
      createdAt: "2026-11-23T06:00:00.000Z", teacherId: "stf_1", ord: now.getTime() * 1000,
    });
    expect(receivedPatch(now)).toEqual({ status: "received", receivedAt: "2026-11-23T06:00:00.000Z" });
    expect(vaultDoc(req("a"), "stf_1", now)).toEqual({ studentId: "stu_1", group: "KYC & Board Records", title: "Birth Certificate", meta: "Received", tag: "RECEIVED", teacherId: "stf_1", ord: now.getTime() * 1000 });
    expect(dateLabel("2026-11-30")).toBe("30 Nov 2026");
  });
});

describe("the guardian's upload", () => {
  const sub = { files: [{ name: "a.jpg", url: "https://f/a.jpg" }, { name: "bad", url: "javascript:x" }], note: "n", submittedAt: "2026-11-22T05:00:00.000Z" };
  it("is checked first, shown as Uploaded, and only https files are linked", () => {
    expect(docState(req("u", { status: "submitted", due: "2026-11-01" }), today)).toBe("submitted");
    expect(docState(req("u", { status: "reupload" }), today)).toBe("reupload");
    const { open } = sortRequests([req("a", { due: "2026-11-24" }), req("u", { status: "submitted", due: "2026-12-30" })]);
    expect(open.map((r) => r.id)).toEqual(["u", "a"]);
    expect(uploadedFiles(req("u", { submission: sub })).map((f) => f.name)).toEqual(["a.jpg"]);
    expect(uploadedFiles(req("u"))).toEqual([]);
  });
  it("asks again with a reason, and files the upload in the vault when received", () => {
    const now = new Date("2026-11-23T06:00:00.000Z");
    expect(validateAskAgain("  ")).toBe("Say what needs to change");
    expect(validateAskAgain("x".repeat(301))).toBe("At most 300 characters");
    expect(askAgainPatch(" Blurry ", now)).toEqual({ status: "reupload", reuploadNote: "Blurry", askedAgainAt: "2026-11-23T06:00:00.000Z" });
    expect(vaultDoc(req("u", { submission: sub }), "stf_1", now)).toMatchObject({ meta: "Uploaded by the guardian", files: [{ name: "a.jpg", url: "https://f/a.jpg" }] });
  });
});
