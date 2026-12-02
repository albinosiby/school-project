const test = require("node:test");
const assert = require("node:assert/strict");
const { slotBooked, newlyCancelled, cancellationNotice } = require("./ptmBookings");

const ctx = { who: "Asha (5-B)", when: "Thu 29 Oct, 4:30 pm" };
const booking = (extra = {}) => ({ slotId: "pts_stf1_202610291630", teacherId: "stf1", teacher: "Ms Rao", studentId: "stu1", status: "Scheduled", ...extra });

test("a slot is taken only while its booking is Scheduled; any cancellation frees it", () => {
  assert.equal(slotBooked(booking()), true);
  for (const b of [booking({ status: "Cancelled", cancelledBy: "teacher" }), booking({ status: "Cancelled", cancelledBy: "parent" }), booking({ status: "Attended" }), undefined]) assert.equal(slotBooked(b), false);
});

test("only a Scheduled -> Cancelled change counts as a cancellation", () => {
  assert.equal(newlyCancelled(booking(), booking({ status: "Cancelled" })), true);
  assert.equal(newlyCancelled(booking({ status: "Cancelled" }), booking({ status: "Cancelled", minutes: "x" })), false);
  assert.equal(newlyCancelled(undefined, booking({ status: "Cancelled" })), false);
});

test("a teacher cancellation tells the parents who cancelled, why, and that they can book again", () => {
  const n = cancellationNotice(booking({ status: "Cancelled", cancelledBy: "teacher", cancelReason: "  Called for exam duty " }), ctx);
  assert.deepEqual(n, { to: "parents", title: "Meeting cancelled by Ms Rao", body: "Thu 29 Oct, 4:30 pm · Called for exam duty · Book another time in the app" });
});

test("a parent cancellation tells the teacher; a school cancellation tells the parents", () => {
  assert.deepEqual(cancellationNotice(booking({ status: "Cancelled", cancelledBy: "parent" }), ctx),
    { to: "teacher", title: "Meeting cancelled: Asha (5-B)", body: "Thu 29 Oct, 4:30 pm · cancelled by the parent" });
  assert.deepEqual(cancellationNotice(booking({ status: "Cancelled", cancelledBy: "school", cancelReason: "The slot was withdrawn" }), ctx),
    { to: "parents", title: "Meeting cancelled", body: "Ms Rao · Thu 29 Oct, 4:30 pm · The slot was withdrawn" });
  assert.equal(cancellationNotice(booking({ status: "Cancelled", cancelledBy: "teacher", teacher: "" }), ctx).title, "Meeting cancelled by Teacher");
});
