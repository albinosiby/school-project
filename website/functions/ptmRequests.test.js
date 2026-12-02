const { test } = require("node:test");
const assert = require("node:assert/strict");
const { requestNotices, placeOf } = require("./ptmRequests");

const ctx = { who: "Asha (5-B)", when: "Thu 3 Dec, 4:30 pm" };
const req = { status: "Requested", teacher: "Ms Rao", mode: "Virtual", agenda: "Maths progress", preferred: "After 3 pm" };
const sched = { ...req, status: "Scheduled", mode: "In-Person", room: "Room 4", link: "", startMs: 1000, mins: 20, note: "Bring the notebook" };

test("a new request tells the teacher with mode, preferred time and agenda", () => {
  assert.deepEqual(requestNotices(undefined, req, ctx), [
    { to: "teacher", key: "new", title: "Meeting request: Asha (5-B)", body: "Online · After 3 pm · Maths progress" },
  ]);
});

test("scheduling tells the guardians the time and the place", () => {
  assert.deepEqual(requestNotices(req, sched, ctx), [
    { to: "parents", key: "sch1000", title: "Meeting scheduled with Ms Rao", body: "Thu 3 Dec, 4:30 pm · In person · Room 4 · Bring the notebook" },
  ]);
  const online = { ...sched, mode: "Virtual", room: "", link: "https://meet.google.com/abc-defg-hij", note: "" };
  assert.equal(requestNotices(req, online, ctx)[0].body, "Thu 3 Dec, 4:30 pm · Google Meet");
});

test("a new time, mode or place is a reschedule; other edits say nothing", () => {
  const later = { ...sched, startMs: 2000 };
  assert.deepEqual(requestNotices(sched, later, ctx), [
    { to: "parents", key: "re2000_In-Person", title: "Meeting rescheduled", body: "Ms Rao · Thu 3 Dec, 4:30 pm · In person · Room 4" },
  ]);
  assert.equal(requestNotices(sched, { ...sched, room: "Library" }, ctx).length, 1);
  assert.deepEqual(requestNotices(sched, { ...sched, joinedAt: "x", updatedAt: "y" }, ctx), []);
});

test("decline and cancellations go to the other side", () => {
  assert.deepEqual(requestNotices(req, { ...req, status: "Declined", declineReason: "On leave" }, ctx), [
    { to: "parents", key: "dec", title: "Meeting request declined", body: "Ms Rao · On leave" },
  ]);
  assert.deepEqual(requestNotices(sched, { ...sched, status: "Cancelled", cancelledBy: "teacher", cancelReason: "Unwell" }, ctx), [
    { to: "parents", key: "cx", title: "Meeting cancelled by Ms Rao", body: "Thu 3 Dec, 4:30 pm · Unwell" },
  ]);
  assert.deepEqual(requestNotices(sched, { ...sched, status: "Cancelled", cancelledBy: "parent" }, ctx), [
    { to: "teacher", key: "cx", title: "Meeting cancelled: Asha (5-B)", body: "Thu 3 Dec, 4:30 pm · cancelled by the parent" },
  ]);
  assert.equal(requestNotices(req, { ...req, status: "Cancelled", cancelledBy: "parent" }, ctx)[0].body, "Request withdrawn · cancelled by the parent");
  assert.deepEqual(requestNotices(sched, { ...sched, status: "Cancelled", cancelledBy: "school", cancelReason: "Holiday" }, ctx), [
    { to: "parents", key: "cx", title: "Meeting cancelled", body: "Ms Rao · Thu 3 Dec, 4:30 pm · Holiday" },
  ]);
});

test("notes shared on completion reach the guardians once", () => {
  const done = { ...sched, status: "Completed", minutes: "More practice at home" };
  assert.deepEqual(requestNotices(sched, done, ctx), [
    { to: "parents", key: "min21", title: "Meeting notes from Ms Rao", body: "More practice at home" },
  ]);
  assert.deepEqual(requestNotices(done, { ...done, updatedAt: "x" }, ctx), []);
  assert.deepEqual(requestNotices(sched, { ...sched, status: "Completed" }, ctx), []);
});

test("deletes and unchanged writes notify nobody", () => {
  assert.deepEqual(requestNotices(req, undefined, ctx), []);
  assert.deepEqual(requestNotices(req, { ...req }, ctx), []);
  assert.equal(placeOf({ mode: "In-Person", room: "" }), "In person");
});
