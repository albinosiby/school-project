const { test } = require("node:test");
const assert = require("node:assert/strict");
const { crewRoute, busChangeMessage, reminderDue, needsCheckInReminder, checkInReminder } = require("./crewNotices");

const bus = { number: "14", routeName: "Route 4B", regNo: "KL-07-AB-4092" };

test("each app opens its own screen", () => {
  assert.equal(crewRoute("driver", "leave"), "/profile/leave");
  assert.equal(crewRoute("attendant", "leave"), "/leave");
  assert.equal(crewRoute("attendant", "home"), "/bus");
  assert.equal(crewRoute("teacher", "leave"), "/profile/leave");
});

test("a bus assigned, changed or removed tells the crew member", () => {
  assert.deepEqual(busChangeMessage({ role: "driver" }, { role: "driver", busId: "bus_14" }, bus),
    { type: "transport", title: "Bus assigned", body: "Bus 14 · Route 4B · KL-07-AB-4092", route: "/home" });
  assert.equal(busChangeMessage({ role: "attendant", busId: "bus_7" }, { role: "attendant", busId: "bus_14" }, bus).title, "Your bus has changed");
  assert.equal(busChangeMessage({ role: "attendant", busId: "bus_7" }, { role: "attendant", busId: "bus_14" }, bus).route, "/bus");
  assert.equal(busChangeMessage({ role: "driver", busId: "bus_7", bus: "Bus 7" }, { role: "driver", busId: "" }, null).body,
    "You are no longer on Bus 7. The transport office will assign a bus.");
});

test("other crew edits and creates say nothing", () => {
  assert.equal(busChangeMessage({ busId: "bus_14", phone: "1" }, { busId: "bus_14", phone: "2" }, bus), null);
  assert.equal(busChangeMessage(undefined, { busId: "bus_14" }, bus), null);
  assert.equal(busChangeMessage({ busId: "bus_14" }, undefined, bus), null);
});

test("the reminder is due in the 15 minutes before the deadline", () => {
  assert.equal(reminderDue("06:15", "06:30"), true);
  assert.equal(reminderDue("06:29", "06:30"), true);
  assert.equal(reminderDue("06:30", "06:30"), false);
  assert.equal(reminderDue("06:14", "06:30"), false);
  assert.equal(reminderDue("07:45", "08:00"), true);
  assert.equal(reminderDue("06:20", "bad"), false);
});

test("only active crew on a bus who have not checked in or are not on leave get it", () => {
  const crew = { authUid: "u1", busId: "bus_14", status: "Active" };
  assert.equal(needsCheckInReminder(crew, "2026-12-03", null), true);
  assert.equal(needsCheckInReminder(crew, "2026-12-03", { in: "06:10" }), false);
  assert.equal(needsCheckInReminder(crew, "2026-12-03", { in: null, status: "Leave" }), false);
  assert.equal(needsCheckInReminder({ ...crew, status: "On leave" }, "2026-12-03", null), false);
  assert.equal(needsCheckInReminder({ ...crew, leaveFrom: "2026-12-02", leaveTo: "2026-12-04" }, "2026-12-03", null), false);
  assert.equal(needsCheckInReminder({ ...crew, leaveFrom: "2026-12-04" }, "2026-12-03", null), true);
  assert.equal(needsCheckInReminder({ ...crew, busId: "" }, "2026-12-03", null), false);
  assert.equal(needsCheckInReminder({ ...crew, authUid: "" }, "2026-12-03", null), false);
  assert.deepEqual(checkInReminder("driver", "06:30"), { type: "attendance", title: "Check in for today", body: "Please check in by 6:30 AM before your trip.", route: "/home" });
});

test("guardians hear once when the bus starts its trip", () => {
  const { tripStartedNotice } = require("./crewNotices");
  const sched = { status: "scheduled", kind: "pickup", date: "2026-12-03", bus: "Bus 14" };
  assert.deepEqual(tripStartedNotice(sched, { ...sched, status: "active" }, "2026-12-03", { number: "14" }),
    { title: "Bus is on its way", body: "Bus 14 has started the morning pickup. Track it live.", route: "/home/track" });
  assert.equal(tripStartedNotice({ ...sched, kind: "drop" }, { ...sched, kind: "drop", status: "active" }, "2026-12-03", { number: "BUS-10" }).body,
    "BUS-10 has left school for the afternoon drop. Track it live.");
  assert.equal(tripStartedNotice(sched, { ...sched, status: "active" }, "2026-12-03", null).body, "Bus 14 has started the morning pickup. Track it live.");
  assert.equal(tripStartedNotice({ ...sched, status: "active" }, { ...sched, status: "active", boarded: 3 }, "2026-12-03", null), null);
  assert.equal(tripStartedNotice(sched, { ...sched, status: "completed" }, "2026-12-03", null), null);
  assert.equal(tripStartedNotice(sched, { ...sched, status: "active" }, "2026-12-04", null), null, "a past day's trip started late sends nothing");
});
