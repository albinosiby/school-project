const test = require("node:test");
const assert = require("node:assert/strict");
const { testHidden, classIdOf, parentCopy, cleanAnswers, gradeAnswers, summaryOf, studentPart, windowOf, sameGrade } = require("./onlineTests");

const q = (id, extra = {}) => ({ id, section: "A", type: "MCQ", prompt: `Q ${id}`, marks: 1, options: ["1", "2", "3", "4"], correct: 1, ...extra });
const paper = (extra = {}) => ({
  title: "Quadratics", cls: "10-B", subject: "Mathematics", status: "live", date: "2026-11-27", time: "10:00", duration: 30, grace: true,
  teacherId: "stf_1", notify: true,
  questions: [q("q1"), q("q2", { marks: 2, correct: 3 }), q("q3", { type: "True / False", options: ["True", "False"], correct: 1 }),
    q("q4", { section: "B", type: "Short Answer", marks: 3, options: [], correct: 0 })],
  ...extra,
});

test("drafts and deleted tests stay with the teacher; upcoming, live and completed are published", () => {
  for (const s of ["upcoming", "live", "completed"]) assert.equal(testHidden({ status: s }), false);
  for (const t of [{ status: "draft" }, { status: "live", deleted: true }, { status: "" }, null]) assert.equal(testHidden(t), true);
});

test("the class comes from classId, else from the label", () => {
  assert.equal(classIdOf({ classId: "cls_9A", cls: "10-B" }), "cls_9A");
  assert.equal(classIdOf({ cls: "10-B" }), "cls_10B");
  assert.equal(classIdOf({ cls: "11-Science-A" }), "cls_11_science_A");
  assert.equal(classIdOf({}), "");
});

test("the parent copy never carries the answer key", () => {
  const c = parentCopy(paper({ startedAt: "2026-11-27T04:30:00.000Z" }), "ts_1");
  assert.equal(JSON.stringify(c).includes("correct"), false);
  assert.deepEqual(c.questionIds, ["q1", "q2", "q3", "q4"]);
  assert.equal(c.totalMarks, 7);
  assert.deepEqual(c.questions[2].options, ["True", "False"]);
  assert.deepEqual(c.questions[3].options, []);
  assert.equal(c.classId, "cls_10B");
  assert.equal(c.resultsPublished, false);
  assert.equal(c.opensAtMs, Date.parse("2026-11-27T04:30:00.000Z"));
});

test("the window: duration from the start, a minute of slack, five more with the grace period", () => {
  const start = Date.parse("2026-11-27T04:30:00.000Z");
  const w = windowOf({ startedAt: "2026-11-27T04:30:00.000Z", duration: 30, grace: true });
  assert.equal(w.endsAtMs, start + 30 * 60e3);
  assert.equal(w.closesAtMs, start + 36 * 60e3);
  assert.equal(windowOf({ startedAt: "2026-11-27T04:30:00.000Z", duration: 30, grace: false }).closesAtMs, start + 31 * 60e3);
  assert.deepEqual(windowOf({ duration: 30 }), { opensAtMs: null, endsAtMs: null, closesAtMs: null });
});

test("answers are kept only for the test's questions and in range", () => {
  const a = cleanAnswers(paper(), { q1: 1, q2: 9, q3: 0, q4: "  x² = 4 so x = ±2  ", q9: 1, q2b: "x" });
  assert.deepEqual(a, { q1: 1, q3: 0, q4: "x² = 4 so x = ±2" });
  assert.deepEqual(cleanAnswers(paper(), { q1: "1", q3: 2, q4: "   " }), {});
  assert.equal(cleanAnswers(paper(), { q4: "y".repeat(3000) }).q4.length, 2000);
  assert.deepEqual(cleanAnswers(paper(), null), {});
});

test("multiple choice and true / false are graded automatically; short answers wait for the teacher", () => {
  const t = paper();
  const g = gradeAnswers(t, { q1: 1, q2: 0, q3: 1, q4: "roots" }, {});
  assert.deepEqual(g, { marks: { q1: 1, q2: 0, q3: 1 }, score: 2, total: 7, pending: 1, percent: 29 });
  const marked = gradeAnswers(t, { q1: 1, q2: 3, q3: 1, q4: "roots" }, { q4: 2 });
  assert.deepEqual(marked, { marks: { q1: 1, q2: 2, q3: 1, q4: 2 }, score: 6, total: 7, pending: 0, percent: 86 });
  assert.equal(gradeAnswers(t, { q4: "roots" }, { q4: 99 }).marks.q4, 3, "the teacher's mark is capped at the question's marks");
  const blank = gradeAnswers(t, {}, {});
  assert.equal(blank.score, 0);
  assert.equal(blank.pending, 0, "an unanswered short question needs no marking");
});

test("the summary is computed from the real results", () => {
  assert.deepEqual(summaryOf([]), { submitted: 0, avg: 0, high: 0, low: 0 });
  assert.deepEqual(summaryOf([{ score: 6, total: 7 }, { score: 2, total: 7 }, { score: 7, total: 7 }]), { submitted: 3, avg: 71, high: 7, low: 2 });
});

test("the parent sees submitted at any time and the score only once results are published", () => {
  const r = { score: 6, total: 7, percent: 86, pending: 0, marks: { q1: 1 }, submittedAt: "2026-11-27T04:40:00Z", answers: { q1: 1 } };
  assert.deepEqual(studentPart({ status: "live" }, r), { submission: { submittedAt: r.submittedAt }, result: null });
  assert.deepEqual(studentPart({ status: "completed" }, r).result, { score: 6, total: 7, percent: 86, pending: 0, marks: { q1: 1 } });
  assert.deepEqual(studentPart({ status: "completed" }, undefined), { submission: null, result: null });
  assert.equal(sameGrade(gradeAnswers(paper(), { q1: 1 }, {}), { ...gradeAnswers(paper(), { q1: 1 }, {}) }), true);
  assert.equal(sameGrade(gradeAnswers(paper(), { q1: 1 }, {}), { score: 0 }), false);
});
