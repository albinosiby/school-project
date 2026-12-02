const { test } = require("node:test");
const assert = require("node:assert/strict");
const { leaveDecision, regularizationDecision, crewLeaveDecision } = require("./staffInbox");

const pending = { status: "Pending", type: "Casual (CL)", from: "2026-12-08", to: "2026-12-09" };

test("a decided staff leave tells the staff member, with the note", () => {
  assert.deepEqual(leaveDecision(pending, { ...pending, status: "Approved", decisionNote: "Enjoy" }), {
    type: "leave", title: "Leave approved", body: "Casual (CL) · 2026-12-08 to 2026-12-09 · Enjoy", route: "/leave",
  });
  assert.equal(leaveDecision(pending, { ...pending, status: "Rejected", to: "2026-12-08" }).body, "Casual (CL) · 2026-12-08");
});

test("only a change to Approved or Rejected notifies", () => {
  assert.equal(leaveDecision(pending, { ...pending, reason: "x" }), null);
  assert.equal(leaveDecision({ ...pending, status: "Approved" }, { ...pending, status: "Approved", decisionNote: "y" }), null);
  assert.equal(leaveDecision(pending, undefined), null);
  assert.equal(crewLeaveDecision(pending, { ...pending, status: "Cancelled" }), null);
});

test("regularization and crew leave decisions", () => {
  const r = { status: "Pending", type: "Missed check-in", date: "2026-12-01", time: "08:05" };
  assert.deepEqual(regularizationDecision(r, { ...r, status: "Approved" }), {
    type: "attendance", title: "Regularization approved", body: "Missed check-in on 2026-12-01 at 08:05", route: "/attendance",
  });
  const c = { status: "Pending", type: "Sick", from: "2026-12-03", to: "2026-12-04", days: 2 };
  assert.equal(crewLeaveDecision(c, { ...c, status: "Rejected", decisionNote: "No cover" }).body, "Sick · 2026-12-03 to 2026-12-04 (2 days) · No cover");
});
