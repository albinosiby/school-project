const { test } = require("node:test");
const assert = require("node:assert/strict");
const { patternOf, questionResult } = require("./questionMarks");

const pattern = [{ key: "a", name: "Section A", questions: 4, marks: 1, attempt: 4 }, { key: "b", name: "Section B", questions: 3, marks: 5, attempt: 2 }];

test("question-wise result: best answers of each section count, questions numbered through the paper", () => {
  const r = questionResult({ pattern }, { questions: { a: [1, 0, null, 1], b: [3, 5, 4] } });
  assert.equal(r.total, 11); assert.equal(r.max, 14); assert.equal(r.attempted, 6); assert.equal(r.count, 7);
  assert.deepEqual(r.sections.map((s) => [s.name, s.scored, s.max, s.attempted]), [["Section A", 2, 4, 3], ["Section B", 9, 10, 3]]);
  assert.deepEqual(r.sections[1].questions, [{ n: 5, score: 3, counts: false }, { n: 6, score: 5, counts: true }, { n: 7, score: 4, counts: true }]);
});

test("no result without a marking scheme, without scores, or for a grade-only paper", () => {
  assert.equal(questionResult({}, { questions: { a: [1] } }), null);
  assert.equal(questionResult({ pattern }, { theory: 9 }), null);
  assert.equal(questionResult({ pattern }, { questions: { a: [null], b: [] } }), null);
  assert.deepEqual(patternOf({ assessmentMode: "grade", pattern }), []);
});
