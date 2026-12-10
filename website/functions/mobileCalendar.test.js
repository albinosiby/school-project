const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calendarDoc, examTimetableDoc, sittingsOf, weeklyOffOf } = require("./mobileCalendar");

const INT = { key: "internal_exam", name: "Internal exam", count: 2 }, SEM = { key: "semester_exam", name: "Semester exam", count: 1 };
const senior = { id: "pat_senior", name: "Senior", grades: ["11", "12"], weeklyOff: { 0: "all", 6: [2, 4] },
  periods: [{ id: "s1", name: "Semester 1", exams: [INT, SEM] }, { id: "s2", name: "Semester 2", exams: [SEM] }],
  calendar: { periods: { s1: { start: "2026-06-01", end: "2026-10-31" } }, exams: { "internal_exam#1": { start: "2026-07-17", end: "2026-07-22" }, "semester_exam#2": { start: "2027-03-01", end: "" } },
    holidays: [{ id: "h2", name: "Study leave", start: "2027-02-20", end: "2027-02-28" }] } };

test("sittings are numbered through the year; a single exam keeps its name", () => {
  assert.deepEqual(sittingsOf(senior.periods).map((s) => [s.key, s.name, s.termName]), [
    ["internal_exam#1", "Internal exam 1", "Semester 1"], ["internal_exam#2", "Internal exam 2", "Semester 1"],
    ["semester_exam#1", "Semester exam 1", "Semester 1"], ["semester_exam#2", "Semester exam 2", "Semester 2"]]);
  assert.deepEqual(sittingsOf([{ id: "t", name: "Term 1", exams: [{ key: "term_exam", name: "Term exam", count: 1 }] }]).map((s) => s.name), ["Term exam"]);
});

test("the calendar lists dated terms, exams and holidays, with the working days of the school and each hierarchy", () => {
  const doc = calendarDoc([senior], { holidays: [{ id: "h1", name: " Independence Day ", start: "2026-08-15", end: "" }, { name: "", start: "2026-01-01" }], weeklyOff: { 0: "all", 3: "all", 6: [9, 3] } }, null);
  assert.deepEqual(doc.weeklyOff, { 0: "all", 3: "all", 6: [3] });
  assert.deepEqual(doc.holidays, [{ id: "h1", name: "Independence Day", start: "2026-08-15", end: "2026-08-15" }]);
  const h = doc.hierarchies[0];
  assert.deepEqual([h.id, h.name, h.grades, h.weeklyOff], ["pat_senior", "Senior", ["11", "12"], { 0: "all", 6: [2, 4] }]);
  assert.deepEqual(h.terms, [{ id: "s1", name: "Semester 1", start: "2026-06-01", end: "2026-10-31" }]); // Semester 2 has no dates
  assert.deepEqual(h.exams, [{ key: "internal_exam#1", name: "Internal exam 1", termName: "Semester 1", start: "2026-07-17", end: "2026-07-22" },
    { key: "semester_exam#2", name: "Semester exam 2", termName: "Semester 2", start: "2027-03-01", end: "2027-03-01" }]);
  assert.deepEqual(h.holidays, [{ id: "h2", name: "Study leave", start: "2027-02-20", end: "2027-02-28" }]);
  // no saved working days: the fallback (from the working-week text), else Sunday
  assert.deepEqual(calendarDoc([], {}, { 0: "all", 6: "all" }).weeklyOff, { 0: "all", 6: "all" });
  assert.deepEqual(calendarDoc([], undefined, null).weeklyOff, { 0: "all" });
  assert.equal(weeklyOffOf("Mon"), null);
});

test("a division's exam timetable: its papers by day with time, only once published", () => {
  const cycle = { title: "Internal exam 1 · Senior", start: "2026-07-17", end: "2026-07-22", publicationState: "published", instructions: "Bring your hall ticket" };
  const papers = [
    { id: "p2", subject: "English", date: "2026-07-18", start: "10:00", duration: 1.5, classIds: ["cls_11A", "cls_11B"], rooms: { cls_11A: "Room 12" }, venue: "Main hall" },
    { id: "p1", subject: "Physics", date: "2026-07-17", start: "09:00", duration: 2, classIds: ["cls_11A"], rooms: { cls_11A: "Room 12" }, scheduleStatus: "Postponed" },
    { id: "p3", subject: "Biology", date: "2026-07-20", start: "09:00", duration: 2, classIds: ["cls_11B"] },
    { id: "p4", subject: "Draft", date: "2026-07-21", start: "09:00", duration: 2, classIds: ["cls_11A"], setupPublished: false },
  ];
  const doc = examTimetableDoc("c1", cycle, papers, "cls_11A", "now");
  assert.deepEqual([doc.cycleId, doc.classId, doc.title, doc.start, doc.end, doc.instructions], ["c1", "cls_11A", "Internal exam 1 · Senior", "2026-07-17", "2026-07-22", "Bring your hall ticket"]);
  assert.deepEqual(doc.papers, [
    { paperId: "p1", subject: "Physics", date: "2026-07-17", start: "09:00", end: "11:00", duration: 2, status: "Postponed" },
    { paperId: "p2", subject: "English", date: "2026-07-18", start: "10:00", end: "11:30", duration: 1.5, status: "Scheduled" }]);
  assert.equal(examTimetableDoc("c1", { ...cycle, publicationState: "draft" }, papers, "cls_11A", "now"), null);
  assert.equal(examTimetableDoc("c1", cycle, papers, "cls_12A", "now"), null);
});
