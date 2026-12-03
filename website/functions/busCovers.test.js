const { test } = require("node:test");
const assert = require("node:assert/strict");
const { planActivate, planEnd, coverAction, assignmentNotice, dailyStep, rangeLabel, dayLabel } = require("./busCovers");
const { busChangeMessage } = require("./crewNotices");

const DEL = Symbol("delete");
// Test Driver (bus_10, "BUS-10") is on leave 4–5 Dec; Ravi drives bus_07 and covers.
const cover = { leaveId: "lv1", busId: "bus_10", bus: "BUS-10", role: "driver", absentCrewId: "crw_td", absentName: "Test Driver",
  coverCrewId: "crw_rv", coverName: "Ravi", coverPrevBusId: "bus_07", from: "2026-12-04", to: "2026-12-05", status: "scheduled" };
const bus10 = { number: "BUS-10", driverId: "crw_td", driver: "Test Driver" };
const bus07 = { number: "7", driverId: "crw_rv", driver: "Ravi" };
const ravi = { name: "Ravi", role: "driver", busId: "bus_07", bus: "Bus 7" };
const absent = { name: "Test Driver", role: "driver", busId: "bus_10", bus: "BUS-10", status: "On leave" };

test("date labels", () => {
  assert.equal(dayLabel("2026-12-05"), "5 Dec");
  assert.equal(rangeLabel("2026-12-04", "2026-12-05"), "4–5 Dec");
  assert.equal(rangeLabel("2026-12-04", "2026-12-04"), "4 Dec");
  assert.equal(rangeLabel("2026-11-30", "2026-12-02"), "30 Nov – 2 Dec");
  assert.equal(rangeLabel("", ""), "");
});

test("activation puts the cover on the bus and takes them off their own bus", () => {
  const p = planActivate(cover, { crew: ravi, bus: bus10, prevBus: bus07 }, { del: DEL });
  assert.equal(p.prevBusId, "bus_07");
  assert.deepEqual(p.crew, { busId: "bus_10", bus: "BUS-10", coverFor: "crw_td", coverUntil: "2026-12-05" }, "no 'Bus BUS-10'");
  assert.deepEqual(p.bus, { driverId: "crw_rv", driver: "Ravi" });
  assert.deepEqual(p.prevBus, { driverId: DEL, driver: DEL });
  assert.deepEqual(p.cover, { status: "active" });
});

test("activation is idempotent once applied", () => {
  const crew = { ...ravi, busId: "bus_10", bus: "BUS-10", coverFor: "crw_td", coverUntil: "2026-12-05" };
  const p = planActivate({ ...cover, status: "active" }, { crew, bus: { ...bus10, driverId: "crw_rv", driver: "Ravi" }, prevBus: { number: "7" } }, { del: DEL });
  assert.deepEqual([p.crew, p.bus, p.prevBus, p.cover], [null, null, null, null]);
  assert.equal(p.prevBusId, "bus_07", "keeps the stored previous bus while covering");
});

test("a spare cover has no previous bus; the current bus wins over a stale coverPrevBusId", () => {
  const spare = planActivate({ ...cover, coverPrevBusId: "" }, { crew: { name: "Ravi", role: "driver" }, bus: bus10, prevBus: null }, { del: DEL });
  assert.equal(spare.prevBusId, "");
  assert.equal(spare.prevBus, null);
  assert.deepEqual(spare.cover, { status: "active" });
  const moved = planActivate({ ...cover, coverPrevBusId: "" }, { crew: ravi, bus: bus10, prevBus: bus07 }, { del: DEL });
  assert.deepEqual(moved.cover, { status: "active", coverPrevBusId: "bus_07" });
});

test("activation skips when the cover or the bus is gone", () => {
  assert.equal(planActivate(cover, { crew: null, bus: bus10 }).skip, "cover crew missing");
  assert.equal(planActivate(cover, { crew: ravi, bus: null }).skip, "bus missing");
});

test("a helper cover takes the attendant seat", () => {
  const c = { ...cover, role: "attendant", coverPrevBusId: "" };
  const p = planActivate(c, { crew: { name: "Sunita", role: "attendant" }, bus: { number: "10", attendantId: "crw_x", attendant: "X" } }, { del: DEL });
  assert.deepEqual(p.bus, { attendantId: "crw_rv", attendant: "Sunita" });
  assert.equal(p.crew.bus, "Bus 10");
});

test("ending gives the bus back to the absent person and the cover back to their bus", () => {
  const crew = { ...ravi, busId: "bus_10", bus: "BUS-10", coverFor: "crw_td", coverUntil: "2026-12-05" };
  const p = planEnd({ ...cover, status: "active" }, { crew, bus: { ...bus10, driverId: "crw_rv", driver: "Ravi" }, absent, prevBus: { number: "7" } }, { del: DEL });
  assert.deepEqual(p.crew, { busId: "bus_07", bus: "Bus 7", coverFor: DEL, coverUntil: DEL });
  assert.deepEqual(p.bus, { driverId: "crw_td", driver: "Test Driver" });
  assert.deepEqual(p.prevBus, { driverId: "crw_rv", driver: "Ravi" });
  assert.deepEqual(p.cover, { status: "ended" });
});

test("ending: absent person moved away -> the bus is left without a driver; previous seat taken -> the cover becomes spare", () => {
  const crew = { ...ravi, busId: "bus_10", bus: "BUS-10", coverFor: "crw_td", coverUntil: "2026-12-05" };
  const p = planEnd({ ...cover, status: "active" }, { crew, bus: { ...bus10, driverId: "crw_rv" }, absent: { ...absent, busId: "bus_03" }, prevBus: { number: "7", driverId: "crw_new" } },
    { del: DEL, status: "cancelled" });
  assert.deepEqual(p.bus, { driverId: DEL, driver: DEL });
  assert.deepEqual(p.crew, { busId: DEL, bus: DEL, coverFor: DEL, coverUntil: DEL });
  assert.equal(p.prevBus, null);
  assert.deepEqual(p.cover, { status: "cancelled" });
});

test("ending is idempotent and never touches the absent person's own record", () => {
  const p = planEnd({ ...cover, status: "ended" }, { crew: ravi, bus: bus10, absent, prevBus: bus07 }, { del: DEL, status: "ended" });
  assert.deepEqual([p.crew, p.bus, p.prevBus, p.cover], [null, null, null, null]);
  assert.equal(Object.keys(p).includes("absent"), false);
  const moved = planEnd(cover, { crew: { ...ravi, busId: "bus_02", coverFor: "crw_td", coverUntil: "2026-12-05" }, bus: bus10, absent, prevBus: bus07 }, { del: DEL, status: null });
  assert.deepEqual(moved.crew, { coverFor: DEL, coverUntil: DEL }, "the office moved the cover meanwhile: only the cover marker goes");
  assert.equal(moved.cover, null);
});

test("what a write asks for", () => {
  const today = "2026-12-04";
  const act = (b, a, t = today) => coverAction(b, a, t);
  assert.deepEqual(act(null, cover), { end: false, endStatus: null, activate: true, expire: false });
  assert.deepEqual(act(null, { ...cover, from: "2026-12-10", to: "2026-12-11" }), { end: false, endStatus: null, activate: false, expire: false });
  const active = { ...cover, status: "active" };
  assert.deepEqual(act(active, active), { end: false, endStatus: null, activate: true, expire: false }, "re-run: activate is a no-op");
  assert.deepEqual(act(active, { ...cover, status: "cancelled" }), { end: true, endStatus: null, activate: false, expire: false });
  assert.deepEqual(act(active, null), { end: true, endStatus: null, activate: false, expire: false });
  assert.deepEqual(act(active, { ...cover, coverCrewId: "crw_ot", coverName: "Other" }), { end: true, endStatus: null, activate: true, expire: false }, "changed: old cover off, new one on");
  assert.deepEqual(act(active, active, "2026-12-06"), { end: true, endStatus: "ended", activate: false, expire: false });
  assert.deepEqual(act(null, cover, "2026-12-07"), { end: false, endStatus: null, activate: false, expire: true });
  assert.deepEqual(act({ ...cover }, { ...cover, status: "cancelled" }), { end: false, endStatus: null, activate: false, expire: false }, "never active: nothing to undo");
});

test("the daily run", () => {
  assert.equal(dailyStep(cover, "2026-12-03"), null);
  assert.equal(dailyStep(cover, "2026-12-04"), "activate");
  assert.equal(dailyStep({ ...cover, status: "active" }, "2026-12-05"), "activate");
  assert.equal(dailyStep({ ...cover, status: "active" }, "2026-12-06"), "end");
  assert.equal(dailyStep(cover, "2026-12-06"), "expire");
  assert.equal(dailyStep({ ...cover, status: "cancelled" }, "2026-12-04"), null);
});

test("the cover hears once when assigned", () => {
  const today = "2026-12-03";
  assert.deepEqual(assignmentNotice(null, cover, today, bus10),
    { type: "transport", title: "Cover duty", body: "You're covering BUS-10 · 4–5 Dec · for Test Driver", route: "/home" });
  assert.equal(assignmentNotice(null, { ...cover, role: "attendant" }, today, { number: "10" }).route, "/bus");
  assert.equal(assignmentNotice(null, { ...cover, role: "attendant" }, today, { number: "10" }).body, "You're covering Bus 10 · 4–5 Dec · for Test Driver");
  assert.equal(assignmentNotice(cover, { ...cover, status: "active" }, today, bus10), null, "activation is not a new assignment");
  assert.ok(assignmentNotice(cover, { ...cover, coverCrewId: "crw_ot" }, today, bus10), "a new person hears");
  assert.ok(assignmentNotice({ ...cover, status: "cancelled" }, cover, today, bus10), "re-assigned after removal");
  assert.equal(assignmentNotice(cover, { ...cover, status: "cancelled" }, today, bus10), null);
  assert.equal(assignmentNotice(null, cover, "2026-12-06", bus10), null, "dates over");
});

test("bus-change push: covering says so, a cover ending says nothing", () => {
  const before = { role: "driver", busId: "bus_07" };
  const after = { role: "driver", busId: "bus_10", bus: "BUS-10", coverFor: "crw_td", coverUntil: "2026-12-05" };
  const m = busChangeMessage(before, after, { number: "BUS-10", routeName: "Route 9" });
  assert.equal(m.title, "Covering BUS-10 until 5 Dec");
  assert.equal(m.route, "/home");
  assert.equal(busChangeMessage(after, { role: "driver", busId: "bus_07" }, bus07), null);
  assert.equal(busChangeMessage(after, { role: "driver", busId: "" }, null), null);
  assert.equal(busChangeMessage(before, { role: "driver", busId: "bus_10" }, { number: "10" }).title, "Your bus has changed");
});
