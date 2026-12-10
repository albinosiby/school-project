const { test } = require("node:test");
const assert = require("node:assert/strict");
const { examDayMessage, paperTime, sitsToday, localHour, remindExamDay } = require("./examDayReminders");

const paper = { id: "p1", cycleId: "c1", subject: "Physics", date: "2026-07-17", start: "10:00", duration: 1.5, venue: "Main hall", rooms: { cls_11A: "Room 12" }, studentIds: ["s1", "s2"], setupPublished: true };

test("the reminder names the subject and the time, and no room", () => {
  assert.equal(paperTime(paper), "10:00 AM – 11:30 AM");
  assert.equal(paperTime({ start: "13:15", duration: 2 }), "1:15 PM – 3:15 PM");
  assert.deepEqual(examDayMessage(paper, { name: "Asha", classId: "cls_11A" }, "Internal exam 1 · Senior"), {
    type: "exam", title: "Exam today · Physics", body: "Asha\nInternal exam 1 · Senior\n10:00 AM – 11:30 AM", route: "/more/exams",
  });
  assert.doesNotMatch(examDayMessage(paper, { name: "Asha", classId: "cls_11A" }, "").body, /Room/);
});

test("only a published paper that is still scheduled for the day counts", () => {
  assert.equal(sitsToday(paper, "2026-07-17"), true);
  assert.equal(sitsToday(paper, "2026-07-18"), false);
  assert.equal(sitsToday({ ...paper, scheduleStatus: "Postponed" }, "2026-07-17"), false);
  assert.equal(sitsToday({ ...paper, setupPublished: false }, "2026-07-17"), false);
});

// a tiny Firestore stand-in: one school with a regional timezone, a cycle, the paper and two students
function fakeDb() {
  const students = { s1: { name: "Asha", classId: "cls_11A", guardianUids: ["u1"] }, s2: { name: "Ravi", classId: "cls_11A", deleted: true, guardianUids: ["u2"] } };
  const doc = (id, data) => ({ id, exists: !!data, data: () => data, get: (k) => data?.[k] });
  const school = {
    id: "sch1",
    collection: (name) => ({
      doc: (id) => name === "students" ? { __student: id } : { get: async () => (name === "set_config" ? doc(id, { timezone: "Asia/Kolkata" }) : doc(id, { title: "Internal exam 1 · Senior" })) },
      where: () => ({ get: async () => ({ docs: [{ id: paper.id, data: () => paper }] }) }),
    }),
  };
  return { collection: () => ({ listDocuments: async () => [school] }), getAll: async (...refs) => refs.map((r) => doc(r.__student, students[r.__student])) };
}

test("sends in the school's morning, once per paper and student, and not after the paper started", async () => {
  const calls = [];
  const deps = { notifyParents: async (sid, rows) => { calls.push(...rows.map((r) => ({ sid, ...r }))); return rows.length; }, guardiansOf: (list) => list.flatMap((s) => (s.guardianUids ?? []).map((uid) => ({ uid, student: s }))) };
  const at = (hhmm) => Date.parse(`2026-07-17T${hhmm}:00+05:30`);
  assert.equal(localHour(at("06:30"), "Asia/Kolkata"), 6);
  assert.equal(await remindExamDay(fakeDb(), deps, at("05:30")), 0); // too early
  assert.equal(await remindExamDay(fakeDb(), deps, at("12:00")), 0); // the morning is over
  assert.equal(await remindExamDay(fakeDb(), deps, at("06:30")), 1);
  assert.deepEqual(calls.map((c) => [c.sid, c.id, c.uid, c.title]), [["sch1", "exam_day_2026-07-17_p1_s1_u1", "u1", "Exam today · Physics"]]); // the deleted student gets none
  assert.doesNotMatch(calls[0].body, /Room/);
});
