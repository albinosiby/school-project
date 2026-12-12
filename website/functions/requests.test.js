const assert = require("node:assert");
const { test } = require("node:test");
const { unlockDecision, gatePassDecision } = require("./requests");

test("an unlock decision tells the teacher the paper and until when", () => {
  const before = { status: "Pending" };
  const row = { subject: "Maths", classLabel: "10-A", examTitle: "Term 1", unlockUntil: "2026-12-14T17:00:00.000Z" };
  assert.deepEqual(unlockDecision(before, { ...row, status: "Approved" }), { title: "Marks entry unlocked", body: "Term 1 · Maths (10-A): you can enter marks until 2026-12-14 17:00" });
  assert.deepEqual(unlockDecision(before, { ...row, status: "Rejected", decisionNote: "Results are compiled" }), { title: "Unlock request rejected", body: "Term 1 · Maths (10-A) · Results are compiled" });
  assert.equal(unlockDecision({ status: "Approved" }, { ...row, status: "Approved" }), null);
});

test("a gate pass decision names who leaves and when", () => {
  assert.deepEqual(gatePassDecision({ status: "Pending" }, { status: "Approved", name: "Asha", date: "2026-12-14", time: "11:30" }), { title: "Gate pass approved", body: "Asha · 2026-12-14 at 11:30" });
  assert.equal(gatePassDecision({ status: "Pending" }, { status: "Pending" }), null);
});
