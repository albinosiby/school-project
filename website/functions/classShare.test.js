const test = require("node:test");
const assert = require("node:assert/strict");
const {
  behaviourShared, behaviourMirror, behaviourNotice, evidenceOf, docState, docFiles, docSubmissionFrom, requestMirror, requestChange, requestNotice, studentClass, stable,
} = require("./classShare");

const log = (extra = {}) => ({
  studentId: "stu1", classId: "cls_5B", teacherId: "stf1", teacher: "Mrs. Rao", kind: "praise", badge: "Peer Tutoring", context: "Maths",
  note: "  Helped two classmates  ", merits: 10, at: "2026-11-26T10:00:00.000Z", status: "Parent notified", notify: true, dossier: true, nominated: false, ...extra,
});

test("a behaviour log is shared only when notify is on, for a student, by a teacher", () => {
  assert.equal(behaviourShared(log()), true);
  assert.equal(behaviourShared(log({ notify: false })), false);
  assert.equal(behaviourShared(log({ notify: "yes" })), false, "only a real true");
  assert.equal(behaviourShared(log({ deleted: true })), false);
  assert.equal(behaviourShared(log({ studentId: "" })), false);
  assert.equal(behaviourShared(log({ teacherId: undefined })), false);
  assert.equal(behaviourShared(null), false);
});

test("the parents' copy keeps the record and drops dossier / internal fields", () => {
  const m = behaviourMirror(log({ dossier: true, status: "Logged to Dossier", ord: 5 }), "S1", "bh1");
  assert.deepEqual(m, {
    logId: "bh1", studentId: "stu1", classId: "cls_5B", teacherId: "stf1", teacher: "Mrs. Rao", kind: "praise", badge: "Peer Tutoring", context: "Maths",
    note: "Helped two classmates", merits: 10, nominated: false, at: "2026-11-26T10:00:00.000Z", evidence: null,
  });
  assert.equal(behaviourMirror(log({ kind: "flag", merits: 10 }), "S1", "bh1").merits, 0, "merits only for praise");
  assert.equal(behaviourMirror(log({ kind: "odd" }), "S1", "bh1").kind, "note");
});

test("only evidence in the log's own behaviour folder is passed on", () => {
  const ok = { attachment: "cert.pdf", attachmentUrl: "https://x/cert.pdf", attachmentPath: "schools/S1/behaviour/stf1/bh1/1_cert.pdf", attachmentType: "application/pdf" };
  assert.deepEqual(evidenceOf(log(ok), "S1", "bh1"), { name: "cert.pdf", url: "https://x/cert.pdf", path: ok.attachmentPath, type: "application/pdf" });
  assert.equal(evidenceOf(log({ ...ok, attachmentPath: "schools/S1/class-resources/u1/bhv_1" }), "S1", "bh1"), null, "the old class-resources folder");
  assert.equal(evidenceOf(log({ ...ok, attachmentPath: "schools/S1/behaviour/stf2/bh1/1_cert.pdf" }), "S1", "bh1"), null, "another teacher's folder");
  assert.equal(evidenceOf(log({ ...ok, attachmentPath: "schools/S1/behaviour/stf1/bh2/1_cert.pdf" }), "S1", "bh1"), null, "another log's folder");
  assert.equal(evidenceOf(log({ ...ok, attachmentPath: "schools/S1/behaviour/stf1/bh1/a/b.pdf" }), "S1", "bh1"), null, "a sub folder");
  assert.equal(evidenceOf(log({ ...ok, attachmentUrl: "http://x" }), "S1", "bh1"), null);
  assert.equal(evidenceOf(log({ attachment: "evidence_12.jpg" }), "S1", "bh1"), null, "a name only (teacher app before uploads)");
});

test("the guardians' push names the child, the badge and the merits", () => {
  assert.deepEqual(behaviourNotice(log(), "Aarav Shah"), { title: "Praise for Aarav Shah: Peer Tutoring", body: "+10 merits · Helped two classmates" });
  assert.equal(behaviourNotice(log({ kind: "flag", badge: "Late Arrival" }), "Aarav").title, "Teacher's note on Aarav: Late Arrival");
  assert.equal(behaviourNotice(log({ kind: "note" }), "").title, "Mrs. Rao wrote about your child");
});

test("student class from classId or grade + section", () => {
  assert.equal(studentClass({ classId: "cls_5B" }), "cls_5B");
  assert.equal(studentClass({ grade: "5", section: "b" }), "cls_5B");
  assert.equal(studentClass({}), "");
});

const file = (name, type = "image/jpeg", path = `schools/S1/doc-requests/dr1/1_${name}`) => ({ name, type, path, url: `https://x/${name}`, size: 10 });

test("document uploads: only the request's folder, photos and PDFs, at most 5", () => {
  const kept = docFiles([file("a.jpg"), file("b.pdf", "application/pdf"), file("c.exe", "application/x-msdownload"),
    file("d.jpg", "image/jpeg", "schools/S1/doc-requests/dr2/1_d.jpg"), file("e.jpg", "image/jpeg", "schools/S1/doc-requests/dr1/x/e.jpg"),
    file("f.jpg", "image/jpeg", "schools/S1/doc-requests/dr1/")], "S1", "dr1");
  assert.deepEqual(kept.map((f) => f.name), ["a.jpg", "b.pdf"]);
  assert.equal(docFiles(Array.from({ length: 8 }, (_, i) => file(`${i}.jpg`)), "S1", "dr1").length, 5);
});

test("a parent's submission must match the request and the student", () => {
  const sub = { requestId: "dr1", studentId: "stu1", uid: "p1", note: "  front and back  ", submittedAt: "2026-11-26T10:00:00Z", files: [file("a.jpg")] };
  const s = docSubmissionFrom(sub, { sid: "S1", requestId: "dr1", studentId: "stu1" });
  assert.equal(s.note, "front and back");
  assert.equal(s.files.length, 1);
  assert.equal(s.uid, "p1");
  assert.equal(docSubmissionFrom({ ...sub, requestId: "dr2" }, { sid: "S1", requestId: "dr1", studentId: "stu1" }), null);
  assert.equal(docSubmissionFrom({ ...sub, studentId: "stu2" }, { sid: "S1", requestId: "dr1", studentId: "stu1" }), null);
  assert.equal(docSubmissionFrom({ ...sub, files: [file("x.exe", "application/x-msdownload")] }, { sid: "S1", requestId: "dr1", studentId: "stu1" }), null);
});

const req = (extra = {}) => ({
  studentId: "stu1", teacherId: "stf1", doc: "Birth Certificate", due: "2026-12-03", priority: "Urgent", note: "Self-attested", notify: true,
  status: "pending", createdAt: "2026-11-26T10:00:00.000Z", ...extra,
});

test("the parents' copy of a request carries its state, the upload and the ask-again note", () => {
  const base = requestMirror(req(), { sid: "S1", requestId: "dr1", classId: "cls_5B", teacher: "Mrs. Rao" });
  assert.deepEqual(base, {
    requestId: "dr1", studentId: "stu1", classId: "cls_5B", teacherId: "stf1", teacher: "Mrs. Rao", doc: "Birth Certificate", due: "2026-12-03",
    priority: "Urgent", note: "Self-attested", status: "pending", reuploadNote: "", submission: null, receivedAt: null, createdAt: "2026-11-26T10:00:00.000Z",
  });
  const sub = { files: [file("a.jpg"), file("bad.jpg", "image/jpeg", "schools/S1/elsewhere/a.jpg")], note: "n", submittedAt: "2026-11-27T09:00:00.000Z" };
  const again = requestMirror(req({ status: "reupload", reuploadNote: "Blurry, please rescan", submission: sub }), { sid: "S1", requestId: "dr1", classId: "cls_5B", teacher: "" });
  assert.equal(again.status, "reupload");
  assert.equal(again.reuploadNote, "Blurry, please rescan");
  assert.deepEqual(again.submission.files.map((f) => f.name), ["a.jpg"]);
  assert.equal(requestMirror(req({ status: "weird" }), { sid: "S1", requestId: "dr1", classId: "", teacher: "" }).status, "pending");
  assert.equal(requestMirror(req({ status: "received", receivedAt: "2026-11-28T00:00:00.000Z" }), { sid: "S1", requestId: "dr1", classId: "", teacher: "" }).receivedAt, "2026-11-28T00:00:00.000Z");
  assert.equal(docState({ status: "Received" }), "received");
});

test("guardians hear about a new request, an ask-again and a received document", () => {
  assert.equal(requestChange(null, req()), "requested");
  assert.equal(requestChange(null, req({ notify: false })), null, "notify switched off");
  assert.equal(requestChange(req(), req({ note: "edited" })), null);
  assert.equal(requestChange(req({ status: "submitted" }), req({ status: "reupload", askedAgainAt: "t1" })), "reupload");
  assert.equal(requestChange(req({ status: "reupload", askedAgainAt: "t1" }), req({ status: "reupload", askedAgainAt: "t1" })), null);
  assert.equal(requestChange(req({ status: "reupload", askedAgainAt: "t1" }), req({ status: "reupload", askedAgainAt: "t2" })), "reupload", "asked again twice");
  assert.equal(requestChange(req({ status: "submitted" }), req({ status: "received" })), "received");
  assert.equal(requestChange(req(), null), null);
  assert.equal(requestNotice("requested", req(), "Aarav").title, "Document needed: Birth Certificate");
  assert.match(requestNotice("requested", req(), "Aarav").body, /For Aarav · due 3 Dec · Self-attested/);
  assert.equal(requestNotice("reupload", req({ reuploadNote: "Blurry" }), "Aarav").body, "Blurry");
  assert.equal(requestNotice("received", req(), "Aarav").title, "Birth Certificate received");
});

test("stable JSON ignores key order", () => {
  assert.equal(stable({ b: 1, a: { d: [1, { y: 1, x: 2 }], c: null } }), stable({ a: { c: null, d: [1, { x: 2, y: 1 }] }, b: 1 }));
});
