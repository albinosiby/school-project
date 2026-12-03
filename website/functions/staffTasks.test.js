const { test } = require("node:test");
const assert = require("node:assert/strict");
const { dueLabel, needsAssignNotice, assignNotice, assignSource, doneAdminNotice, staffAppUsers } = require("./staffTasks");

const task = {
  title: "Fix the tap in the staff room", details: "Leaking since Monday", location: "Staff room, 1st floor",
  priority: "High", dueDate: "2026-12-05", dueTime: "16:30", assigneeStaffId: "stf_9", assigneeName: "Ravi Kumar",
  assigneeDesignation: "Plumber", status: "Open", createdAt: "2026-12-03T09:00:00.000Z", updatedAt: "2026-12-03T09:00:00.000Z",
};

test("due label: day and 12-hour time, day only, or nothing", () => {
  assert.equal(dueLabel(task), "5 Dec 4:30 PM");
  assert.equal(dueLabel({ dueDate: "2026-12-05" }), "5 Dec");
  assert.equal(dueLabel({ dueDate: "2026-12-05", dueTime: "" }), "5 Dec");
  assert.equal(dueLabel({}), "");
});

test("a new task tells the assignee in the Staff app, opening the task", () => {
  assert.deepEqual(assignNotice(null, task, "tsk_1_ab"), {
    type: "general", title: "New task: Fix the tap in the staff room",
    body: "Staff room, 1st floor · due 5 Dec 4:30 PM · High", route: "/tasks/tsk_1_ab",
  });
  assert.equal(assignNotice(null, { ...task, location: "", dueTime: undefined }, "t").body, "due 5 Dec · High");
});

test("only assignment or reassignment of an active task notifies", () => {
  assert.equal(needsAssignNotice(null, task), true);
  assert.equal(needsAssignNotice(task, { ...task, assigneeStaffId: "stf_10" }), true);
  assert.equal(needsAssignNotice(task, { ...task, title: "Edited" }), false);
  assert.equal(needsAssignNotice(task, { ...task, status: "In progress" }), false);
  assert.equal(needsAssignNotice(null, { ...task, status: "Cancelled" }), false);
  assert.equal(needsAssignNotice(task, { ...task, status: "Done", assigneeStaffId: "stf_10" }), false);
  assert.equal(needsAssignNotice(task, null), false);
  assert.equal(assignNotice(task, { ...task, priority: "Urgent" }, "t"), null);
});

test("the dedupe key changes per assignee and per write", () => {
  const a = assignSource("t1", task);
  assert.equal(a, "task:t1:stf_9:2026-12-03T09:00:00.000Z");
  assert.notEqual(assignSource("t1", { ...task, assigneeStaffId: "stf_10" }), a);
  assert.notEqual(assignSource("t1", { ...task, updatedAt: "2026-12-04T09:00:00.000Z" }), a);
  assert.equal(assignSource("t1", { ...task, updatedAt: undefined }), a);
});

test("Done puts a row in the admin bell linking to the task", () => {
  const started = { ...task, status: "In progress" };
  assert.deepEqual(doneAdminNotice(started, { ...started, status: "Done", doneNote: "Replaced the washer" }, "tsk_1_ab"), {
    category: "ops", title: "Task done: Fix the tap in the staff room",
    body: "by Ravi Kumar · Staff room, 1st floor · “Replaced the washer”", href: "/tasks?id=tsk_1_ab",
  });
  assert.equal(doneAdminNotice(task, { ...task, status: "Done", location: "" }, "t").body, "by Ravi Kumar");
  assert.equal(doneAdminNotice({ ...task, status: "Done" }, { ...task, status: "Done", doneNote: "x" }, "t"), null);
  assert.equal(doneAdminNotice(task, { ...task, status: "Cancelled" }, "t"), null);
  assert.equal(doneAdminNotice(task, null, "t"), null);
});

test("long titles are clipped and only Staff app logins are pushed", () => {
  const long = "x".repeat(300);
  assert.ok(assignNotice(null, { ...task, title: long }, "t").title.length <= 110);
  const u = (role) => ({ get: (k) => (k === "role" ? role : undefined) });
  assert.equal(staffAppUsers([u("staff"), u("attendant"), u("teacher"), u("driver"), u("admin")]).length, 2);
});
