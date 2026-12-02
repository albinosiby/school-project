import { describe, expect, it } from "vitest";
import {
  actionsOf, addMins, classIdOfLabel, cutoffPercent, duplicateAt, emptyTestForm, endPatch, filterTests, fmtTime, formOfTest, newTestCode, newTsId,
  gradeAnswers, markPatch, ownTests, paperLine, questionDraft, resultsOfTest, summaryOf, answerText, questionError, questionFrom, resultFigures, reuseCode, reusedTest, savedTest, sectionMarks, statusOnSave,
  statusPill, tabCounts, testOf, testWhen, validateTest, type Question,
} from "./logic";
import { base, mcq, test } from "./fixtures";

const now = new Date(2026, 10, 23, 12, 0);
const q = (x: Record<string, unknown>) => x as unknown as Question;

describe("reading a test (OnlineTest.fromJson)", () => {
  it("fills the app's defaults", () => {
    expect(testOf({ id: "t" })).toEqual({
      id: "t", code: "", title: "", cls: "", subject: "", type: "Unit Test", status: "draft", date: "", time: "09:30", duration: 45, students: 40,
      cutoff: 36, proctor: false, grace: false, notify: false, nq: 0, results: null, questions: [],
    });
    expect(testOf({ id: "t", questions: [{ prompt: "P" }], results: { submitted: 3 } }).questions[0]).toEqual({ id: "", section: "A", type: "MCQ", prompt: "P", marks: 1, options: [], correct: 0 });
  });
  it("keeps only the teacher's own tests, newest ord first", () => {
    expect(ownTests(base.ts_tests, "stf_1").map((t) => t.id)).toEqual(["dr", "up", "live", "done"]);
  });
});

describe("the list", () => {
  const tests = ownTests(base.ts_tests, "stf_1");
  it("counts and filters by tab and search", () => {
    expect(tabCounts(tests)).toEqual({ all: 4, live: 1, upcoming: 1, draft: 1, completed: 1 });
    expect(filterTests(tests, "all", "science").map((t) => t.id)).toEqual(["dr"]);
    expect(filterTests(tests, "all", "10-b").map((t) => t.id)).toEqual(["up", "live", "done"]);
    expect(filterTests(tests, "completed", "").map((t) => t.id)).toEqual(["done"]);
  });
  it("labels the schedule and the status", () => {
    expect(fmtTime("09:30")).toBe("09:30 AM");
    expect(fmtTime("13:05")).toBe("01:05 PM");
    expect(fmtTime("00:15")).toBe("12:15 AM");
    expect(addMins("09:30", 45)).toBe("10:15");
    expect(addMins("23:30", 45)).toBe("00:15");
    expect(testWhen({ date: "2026-11-24", time: "09:30" }, "2026-11-23")).toBe("Tomorrow, 09:30 AM");
    expect(testWhen({ date: "2026-11-27", time: "11:00" }, "2026-11-23")).toBe("Fri, 27 Nov • 11:00 AM");
    expect(testWhen({ date: "", time: "11:00" }, "2026-11-23")).toBe("11:00 AM");
    expect(statusPill({ status: "live", date: "", time: "" }, "2026-11-23")).toEqual({ label: "Live now", tone: "danger" });
    expect(statusPill({ status: "upcoming", date: "2026-11-24", time: "09:30" }, "2026-11-23").tone).toBe("brand");
    expect(statusPill({ status: "upcoming", date: "2026-12-24", time: "09:30" }, "2026-11-23").tone).toBe("neutral");
    expect(paperLine({ nq: 3, questions: [q(mcq("a"))], duration: 30, proctor: true })).toBe("3 MCQs • 30 Mins • Timed Quiz");
    expect(paperLine({ nq: 0, questions: [], duration: 30, proctor: false })).toBe("0 Questions • 30 Mins • Auto-Grading Enabled");
  });
  it("offers the app's actions per status", () => {
    expect(actionsOf("draft")).toEqual({ edit: true, start: false, end: false, reuse: false, remove: true });
    expect(actionsOf("upcoming")).toEqual({ edit: true, start: true, end: false, reuse: false, remove: true });
    expect(actionsOf("live")).toEqual({ edit: false, start: false, end: true, reuse: false, remove: false });
    expect(actionsOf("completed")).toEqual({ edit: false, start: false, end: false, reuse: true, remove: true });
  });
});

describe("the form", () => {
  const form = () => ({ ...emptyTestForm(now, "10-B", "Mathematics"), title: "Trig", cutoff: "2", questions: [q(mcq("a", { marks: 2 })), q(mcq("b", { section: "B", marks: 3 }))] });
  it("starts tomorrow at 09:30 for 45 minutes with an 18-mark cutoff", () => {
    expect(emptyTestForm(now)).toMatchObject({ date: "2026-11-24", time: "09:30", duration: "45", cutoff: "18", type: "Unit Test", proctor: true, grace: true, notify: true });
  });
  it("turns the stored cutoff percentage back into marks", () => {
    const t = testOf(test("x", { cutoff: 50 })); // 4 marks
    expect(formOfTest(t, now).cutoff).toBe("2");
    expect(formOfTest(testOf(test("y", { cutoff: 36, questions: [] })), now).cutoff).toBe("18");
    expect(formOfTest(testOf(test("z", { type: "Odd" })), now).type).toBe("Unit Test");
  });
  it("validates like the app", () => {
    const ctx = { classes: ["10-B", "9-A"], subjects: ["Mathematics", "Physics"], publish: true };
    expect(validateTest(form(), ctx)).toEqual({});
    expect(validateTest({ ...form(), title: "ab", duration: "4", cutoff: "6" }, ctx)).toEqual({ title: "Enter a title (min 3 characters)", duration: "5–300 mins", cutoff: "Max 5" });
    expect(validateTest({ ...form(), duration: "301", cutoff: "" }, ctx)).toMatchObject({ duration: "5–300 mins", cutoff: "Max 5" });
    expect(validateTest({ ...form(), subject: "Science" }, ctx).subject).toBe("Select an assigned class and a subject listed in your teaching profile.");
    expect(validateTest({ ...form(), cls: "12-A" }, ctx).cls).toBeTruthy();
    expect(validateTest({ ...form(), questions: [] }, ctx)).toEqual({ questions: "Add at least one question before publishing" });
    expect(validateTest({ ...form(), questions: [], cutoff: "99" }, { ...ctx, publish: false })).toEqual({});
  });
  it("computes the cutoff percent and section marks", () => {
    expect(cutoffPercent({ cutoff: "2", questions: form().questions })).toBe(40);
    expect(cutoffPercent({ cutoff: "18", questions: [] })).toBe(1800);
    expect(sectionMarks(form().questions, "B")).toBe(3);
  });
  it("decides the saved status", () => {
    expect(statusOnSave(false)).toBe("draft");
    expect(statusOnSave(true)).toBe("upcoming");
    expect(statusOnSave(true, { status: "draft" })).toBe("upcoming");
    expect(statusOnSave(true, { status: "live" })).toBe("live");
    expect(statusOnSave(false, { status: "upcoming" })).toBe("draft");
  });
  it("writes a new test the way the bloc does", () => {
    const out = savedTest({ ...form(), cutoff: "2" }, { publish: true, count: 4, students: 3 });
    expect(out.doc).toEqual({
      code: "TEST-MATH10B-05", title: "Trig", cls: "10-B", subject: "Mathematics", type: "Unit Test", status: "upcoming", date: "2026-11-24", time: "09:30",
      duration: 45, students: 3, cutoff: 40, proctor: true, grace: true, notify: true, nq: 2, results: null, questions: form().questions,
    });
    expect(out.notice).toBe('Test "Trig" scheduled for Class 10-B');
    expect(out.message).toBe("Test published");
    const draft = savedTest({ ...form(), notify: true }, { publish: false, count: 0, students: 3 });
    expect(draft.doc.status).toBe("draft");
    expect(draft.notice).toBeNull();
    expect(draft.message).toBe("Draft saved");
    expect(savedTest({ ...form(), notify: false }, { publish: true, count: 0, students: 3 }).notice).toBeNull();
  });
  it("keeps code, students and results on an edit", () => {
    const existing = testOf(test("x", { code: "TEST-OLD", students: 42, results: null, status: "draft" }));
    const out = savedTest({ ...form(), subject: "Physics" }, { publish: true, existing, count: 9, students: 3 });
    expect(out.doc).toMatchObject({ code: "TEST-OLD", students: 42, results: null, subject: "Physics", status: "upcoming" });
    expect(out.message).toBe("Changes saved");
  });
  it("codes new tests and reused copies", () => {
    expect(newTestCode("Science", "9-A", 0)).toBe("TEST-SCIE9A-01");
    expect(newTestCode("Art", "10-B", 11)).toBe("TEST-ART10B-12");
    expect(reuseCode("10-B", 4)).toBe("TEST-10B-5");
    expect(newTsId()).toMatch(/^ts__[0-9a-z]+$/);
  });
});

describe("actions", () => {
  const done = testOf(test("done", { status: "completed", results: { submitted: 40, avg: 71, high: 3, low: 1 } }));
  it("ends with the app's summary and reuses as a draft copy", () => {
    expect(endPatch([{ score: 6, total: 7 }, { score: 2, total: 7 }, { score: 7, total: 7 }])).toEqual({ status: "completed", results: { submitted: 3, avg: 71, high: 7, low: 2 } });
    expect(endPatch([])).toEqual({ status: "completed", results: { submitted: 0, avg: 0, high: 0, low: 0 } });
    const copy = reusedTest(done, 4);
    expect(copy).toMatchObject({ status: "draft", title: "Test done (Copy)", results: null, code: "TEST-10B-5", cls: "10-B", questions: done.questions });
    expect(copy).not.toHaveProperty("id");
  });
  it("figures the results", () => {
    expect(resultFigures(done)).toEqual({ submitted: 40, students: 42, avg: 71, high: 3, low: 1, total: 4, submittedPct: 95, cutoffMarks: 2, missing: 2 });
    expect(resultFigures(testOf(test("u")))).toBeNull();
  });
});

describe("questions (the question sheet)", () => {
  it("defaults marks by type and checks the sheet", () => {
    expect(questionDraft("Short Answer", "B")).toEqual({ type: "Short Answer", section: "B", prompt: "", marks: "3", options: ["", "", "", ""], correct: 0 });
    const d = questionDraft("MCQ", "A");
    expect(d.marks).toBe("1");
    expect(questionError(d)).toBe("Enter the question prompt");
    expect(questionError({ ...d, prompt: "P", marks: "0" })).toBe("Marks must be at least 1");
    expect(questionError({ ...d, prompt: "P", options: ["a", "", "", ""] })).toBe("Provide at least two options");
    expect(questionError({ ...d, prompt: "P", options: ["a", "b", "", ""], correct: 2 })).toBe("The correct key must have text");
    expect(questionError({ ...d, prompt: "P", options: ["a", "b", "", ""], correct: 1 })).toBeNull();
    expect(questionError({ ...questionDraft("Short Answer", "B"), prompt: "Why?" })).toBeNull();
  });
  it("builds the question like the app: four MCQ options, fixed True / False, none for short answers", () => {
    expect(questionFrom({ type: "MCQ", section: "A", prompt: " P ", marks: "2", options: [" a ", "b", "", ""], correct: 1 }, "q_1"))
      .toEqual({ id: "q_1", section: "A", type: "MCQ", prompt: "P", marks: 2, options: ["a", "b", "", ""], correct: 1 });
    expect(questionFrom({ type: "True / False", section: "C", prompt: "T", marks: "1", options: ["x", "", "", ""], correct: 1 }, "q_2").options).toEqual(["True", "False"]);
    expect(questionFrom({ type: "Short Answer", section: "B", prompt: "S", marks: "3", options: ["x", "", "", ""], correct: 0 }, "q_3").options).toEqual([]);
  });
  it("duplicates right after the original", () => {
    const qs = [q(mcq("a")), q(mcq("b"))];
    expect(duplicateAt(qs, 0, "a2").map((x) => x.id)).toEqual(["a", "a2", "b"]);
  });
  it("maps class labels back to ids", () => {
    expect(classIdOfLabel("10-B", ["cls_9A", "cls_10B"])).toBe("cls_10B");
    expect(classIdOfLabel("11-A", ["cls_9A"])).toBeUndefined();
  });
});

describe("results", () => {
  const paper = testOf(test("p", { questions: [mcq("q1"), mcq("q2", { type: "True / False", options: ["True", "False"], correct: 0 }), mcq("q3", { section: "B", type: "Short Answer", marks: 3, options: [] })] }));
  it("grades like the server: automatic questions against the key, short answers by the teacher", () => {
    expect(gradeAnswers(paper.questions, { q1: 1, q2: 1, q3: "x" }, {})).toEqual({ marks: { q1: 1, q2: 0 }, score: 1, total: 5, pending: 1, percent: 20 });
    expect(gradeAnswers(paper.questions, { q1: 1, q2: 0, q3: "x" }, { q3: 9 })).toEqual({ marks: { q1: 1, q2: 1, q3: 3 }, score: 5, total: 5, pending: 0, percent: 100 });
    expect(gradeAnswers(paper.questions, {}, {}).pending).toBe(0);
  });
  it("reads the teacher's own results by roll and patches a mark", () => {
    const rows = resultsOfTest(base.ts_test_results, "live", "stf_1");
    expect(rows.map((r) => r.name)).toEqual(["Aarav Mehta", "Bina Rao"]);
    expect(summaryOf(rows)).toEqual({ submitted: 2, avg: 50, high: 2, low: 1 });
    const r = resultsOfTest([{ id: "p_s", teacherId: "stf_1", testId: "p", studentId: "s", answers: { q1: 1, q3: "x" }, score: 1, total: 5, pending: 1 }], "p", "stf_1")[0]!;
    expect(markPatch(paper, r, "q3", 2)).toEqual({ manual: { q3: 2 }, marks: { q1: 1, q2: 0, q3: 2 }, score: 3, total: 5, pending: 0, percent: 60 });
    expect(answerText(paper.questions[0]!, 1)).toBe("B. 1/2");
    expect(answerText(paper.questions[2]!, undefined)).toBe("No answer");
  });
});
