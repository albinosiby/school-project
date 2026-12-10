const { test } = require("node:test");
const assert = require("node:assert/strict");
const { assignmentPlanDoc, parentCopies } = require("./assignmentPlan");

test("the plan lists each class's subjects with their assignment count and marks, by term or by year", () => {
  const source = {
    classes: [{ id: "cls_8A", grade: "8", subjects: ["Maths", "English", "Art"] }, { id: "cls_9A", grade: "9", subjects: ["Maths"] },
      { id: "cls_11_science_A", grade: "11", streamId: "science" }, { id: "cls_7A", grade: "7", deleted: true, subjects: ["Maths"] }],
    plans: [
      { id: "plan_8", assignments: { enabled: true, scope: "term", count: 2, maxMarks: 10, subjects: { Maths: { enabled: true, count: 3, maxMarks: 20 }, Art: { enabled: false, count: null, maxMarks: null } } } },
      { id: "plan_9", assignments: { enabled: false, scope: "term", count: 2, maxMarks: 10 } },
      { id: "plan_11_science", assignments: { enabled: true, scope: "year", count: 4, maxMarks: 25 } },
      { id: "plan_7", assignments: { enabled: true, scope: "term", count: 2, maxMarks: 10 } },
    ],
    patterns: [{ id: "pat_middle", grades: ["8", "9"], periods: [{ id: "t1", name: "Term 1" }, { id: "t2", name: "Term 2" }] }, { id: "pat_senior", grades: ["11"], periods: [{ id: "s1", name: "Semester 1" }] }],
    schemes: [{ id: "scheme_11_science", subjects: [{ subject: "Physics" }, { subject: "Chemistry" }] }],
    catalog: ["Maths"],
  };
  assert.deepEqual(assignmentPlanDoc(source), { classes: {
    cls_8A: { periods: [{ id: "t1", name: "Term 1" }, { id: "t2", name: "Term 2" }], subjects: { English: { count: 2, maxMarks: 10 }, Maths: { count: 3, maxMarks: 20 } } },
    cls_11_science_A: { periods: [{ id: "year", name: "Year" }], subjects: { Chemistry: { count: 4, maxMarks: 25 }, Physics: { count: 4, maxMarks: 25 } } },
  } });
});

test("each marked student gets a copy; invalid marks are not passed on", () => {
  const a = { classId: "cls_8A", subject: "Maths", periodId: "t1", periodName: "Term 1", number: 2, maxMarks: 20, title: "Fractions", date: "2026-07-01", marks: { s1: 15, s2: 25, s3: 4.5, s4: 0 } };
  const copies = parentCopies("cls_8A__maths__t1__2", a, "now");
  assert.deepEqual(Object.keys(copies), ["s1__cls_8A__maths__t1__2", "s4__cls_8A__maths__t1__2"]);
  assert.deepEqual(copies["s1__cls_8A__maths__t1__2"], { studentId: "s1", classId: "cls_8A", subject: "Maths", periodId: "t1", periodName: "Term 1", number: 2, maxMarks: 20, title: "Fractions", date: "2026-07-01", marks: 15, updatedAt: "now" });
  assert.deepEqual(parentCopies("x", { ...a, deleted: true }, "now"), {});
  assert.deepEqual(parentCopies("x", undefined, "now"), {});
});
