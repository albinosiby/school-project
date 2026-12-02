const test = require("node:test");
const assert = require("node:assert/strict");
const { FieldValue } = require("firebase-admin/firestore");
const { leaveDays, excusalTarget, planExcusal, relevantChange, reconcileLeave, MAX_DAYS } = require("./leaveExcuse");

/** A tiny in-memory Firestore: enough for reconcileLeave (docs, two equality filters, a transaction). */
function fakeDb(seed = {}) {
  const store = new Map(Object.entries(seed).map(([p, d]) => [p, structuredClone(d)]));
  const snap = (path) => ({ id: path.split("/").pop(), exists: store.has(path), data: () => structuredClone(store.get(path)) });
  const ref = (path) => ({ path, collection: (c) => col(`${path}/${c}`) });
  const col = (path) => {
    const query = (filters) => ({
      _query: true, path, filters,
      where: (f, op, v) => query([...filters, [f, v]]),
    });
    return { ...query([]), doc: (id) => ref(`${path}/${id}`) };
  };
  const writes = [];
  const apply = (path, data, merge) => {
    const next = merge ? structuredClone(store.get(path) ?? {}) : {};
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v.isEqual === "function" && v.isEqual(FieldValue.delete())) delete next[k];
      else next[k] = structuredClone(v);
    }
    store.set(path, next);
  };
  return {
    store, writes,
    collection: (c) => col(c),
    async runTransaction(fn) {
      const pending = [];
      const tx = {
        async get(target) {
          if (!target._query) return snap(target.path);
          const docs = [...store.keys()].filter((p) => p.startsWith(`${target.path}/`) && !p.slice(target.path.length + 1).includes("/"))
            .filter((p) => target.filters.every(([f, v]) => store.get(p)[f] === v)).map(snap);
          return { docs };
        },
        update(r, data) { assert.ok(store.has(r.path), `update of a missing doc ${r.path}`); pending.push([r.path, data, true]); },
        set(r, data) { pending.push([r.path, data, false]); },
      };
      const out = await fn(tx);
      for (const w of pending) { writes.push(w[0]); apply(...w); }
      return out;
    },
  };
}

const S = "schools/S1";
const leave = (extra = {}) => ({ studentId: "stu1", classId: "cls_5B", from: "2026-11-23", to: "2026-11-24", status: "Approved", cat: "medical", ...extra });
const reg = (date, period, marks) => ({ classId: "cls_5B", date, period, total: 30, marks, submitted: true, teacherId: "stf1", updatedAt: `${date}T09:0${period}:00Z` });
const seed = (l = leave()) => ({
  [`${S}/student_leaves/lv1`]: l,
  [`${S}/ops_attendance/2026-11-23_cls_5B_1`]: reg("2026-11-23", 1, { stu1: "A", stu2: "L" }),
  [`${S}/ops_attendance/2026-11-23_cls_5B_2`]: reg("2026-11-23", 2, { stu1: "A" }),
  [`${S}/ops_attendance/2026-11-24_cls_5B_1`]: reg("2026-11-24", 1, { stu1: "L", stu2: "A" }),
  [`${S}/ops_attendance/2026-11-25_cls_5B_1`]: reg("2026-11-25", 1, { stu1: "A" }),
  [`${S}/ops_attendance/2026-11-23_cls_6A_1`]: { ...reg("2026-11-23", 1, { stu1: "A" }), classId: "cls_6A" },
});
const marks = (db, id) => db.store.get(`${S}/ops_attendance/${id}`).marks;
const setLeave = (db, patch) => Object.assign(db.store.get(`${S}/student_leaves/lv1`), patch);

test("leave days: inclusive, one day when `to` is missing or earlier, capped", () => {
  assert.deepEqual(leaveDays("2026-11-29", "2026-12-02"), ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepEqual(leaveDays("2026-11-29", ""), ["2026-11-29"]);
  assert.deepEqual(leaveDays("2026-11-29", "2026-11-01"), ["2026-11-29"]);
  assert.deepEqual(leaveDays("29/11/2026", "2026-12-01"), []);
  assert.equal(leaveDays("2026-01-01", "2026-12-31").length, MAX_DAYS);
});

test("any approved leave is excused (medical or not); pending, rejected and deleted are not", () => {
  assert.ok(excusalTarget(leave()));
  assert.ok(excusalTarget(leave({ cat: "leave", type: "Family Event" })));
  assert.ok(excusalTarget(leave({ status: "approved" })));
  for (const l of [leave({ status: "Pending" }), leave({ status: "Rejected" }), leave({ deleted: true }), leave({ classId: "" }), leave({ from: "" }), null]) assert.equal(excusalTarget(l), null);
});

test("only status / date / class / student changes of an approved (or formerly approved) leave are handled", () => {
  assert.equal(relevantChange(leave({ status: "Pending" }), leave()), true);
  assert.equal(relevantChange(leave(), leave({ status: "Rejected" })), true);
  assert.equal(relevantChange(leave(), undefined), true);
  assert.equal(relevantChange(leave(), leave({ to: "2026-11-25" })), true);
  assert.equal(relevantChange(leave(), leave({ excusedMarks: 2, excusedAt: "x" })), false);
  assert.equal(relevantChange(leave({ status: "Pending" }), leave({ status: "Pending", reason: "x" })), false);
  assert.equal(relevantChange(undefined, leave({ status: "Pending" })), false);
});

test("plan: A in the leave's dates becomes E; L, other students, other classes and other days stay", () => {
  const registers = Object.entries(seed()).filter(([p]) => p.includes("ops_attendance")).map(([p, d]) => ({ ...d, id: p.split("/").pop() }));
  const p = planExcusal({ leave: leave(), record: null, registers });
  assert.deepEqual(p.writes, [{ id: "2026-11-23_cls_5B_1", studentId: "stu1", code: "E" }, { id: "2026-11-23_cls_5B_2", studentId: "stu1", code: "E" }]);
  assert.deepEqual(p.changes.map((c) => [c.id, c.prev]), [["2026-11-23_cls_5B_1", "A"], ["2026-11-23_cls_5B_2", "A"]]);
});

test("approve -> E with a record; again -> nothing; revert -> exactly those marks back to A", async () => {
  const db = fakeDb(seed());
  const first = await reconcileLeave(db, "S1", "lv1", () => "T1");
  assert.equal(first.excused, 2);
  assert.deepEqual(marks(db, "2026-11-23_cls_5B_1"), { stu1: "E", stu2: "L" });
  assert.deepEqual(marks(db, "2026-11-23_cls_5B_2"), { stu1: "E" });
  assert.deepEqual(marks(db, "2026-11-24_cls_5B_1"), { stu1: "L", stu2: "A" });
  assert.deepEqual(marks(db, "2026-11-25_cls_5B_1"), { stu1: "A" });
  assert.deepEqual(marks(db, "2026-11-23_cls_6A_1"), { stu1: "A" });
  const rec = db.store.get(`${S}/leave_excusals/lv1`);
  assert.equal(rec.state, "applied");
  assert.deepEqual(rec.changes.map((c) => c.id), ["2026-11-23_cls_5B_1", "2026-11-23_cls_5B_2"]);
  assert.equal(db.store.get(`${S}/student_leaves/lv1`).excusedMarks, 2);

  // idempotent: a second run (e.g. the trigger fired again) writes nothing
  db.writes.length = 0;
  const again = await reconcileLeave(db, "S1", "lv1", () => "T2");
  assert.equal(again.writes.length, 0);
  assert.deepEqual(db.writes, []);

  // a teacher puts one mark back to A on purpose: a later run leaves it
  marks(db, "2026-11-23_cls_5B_2").stu1 = "A";
  await reconcileLeave(db, "S1", "lv1");
  assert.equal(marks(db, "2026-11-23_cls_5B_2").stu1, "A");

  // revert: only our remaining E goes back; the record says reverted and the leave loses its count
  setLeave(db, { status: "Pending" });
  const back = await reconcileLeave(db, "S1", "lv1", () => "T3");
  assert.equal(back.restored, 1);
  assert.deepEqual(marks(db, "2026-11-23_cls_5B_1"), { stu1: "A", stu2: "L" });
  assert.equal(db.store.get(`${S}/leave_excusals/lv1`).state, "reverted");
  assert.deepEqual(db.store.get(`${S}/leave_excusals/lv1`).changes, []);
  assert.equal("excusedMarks" in db.store.get(`${S}/student_leaves/lv1`), false);

  // reverted twice: nothing more happens
  db.writes.length = 0;
  await reconcileLeave(db, "S1", "lv1");
  assert.deepEqual(db.writes, []);
});

test("a mark changed after the excusal is not restored on revert", async () => {
  const db = fakeDb(seed());
  await reconcileLeave(db, "S1", "lv1");
  marks(db, "2026-11-23_cls_5B_1").stu1 = "L";
  setLeave(db, { status: "Rejected" });
  await reconcileLeave(db, "S1", "lv1");
  assert.equal(marks(db, "2026-11-23_cls_5B_1").stu1, "L");
  assert.equal(marks(db, "2026-11-23_cls_5B_2").stu1, "A");
});

test("moving the dates of an approved leave moves the excusal; deleting the leave reverts it", async () => {
  const db = fakeDb(seed());
  await reconcileLeave(db, "S1", "lv1");
  setLeave(db, { from: "2026-11-24", to: "2026-11-25" });
  const moved = await reconcileLeave(db, "S1", "lv1");
  assert.equal(moved.restored, 2);
  assert.equal(moved.excused, 1);
  assert.equal(marks(db, "2026-11-23_cls_5B_1").stu1, "A");
  assert.equal(marks(db, "2026-11-25_cls_5B_1").stu1, "E");
  assert.equal(db.store.get(`${S}/student_leaves/lv1`).excusedMarks, 1);

  db.store.delete(`${S}/student_leaves/lv1`);
  await reconcileLeave(db, "S1", "lv1");
  assert.equal(marks(db, "2026-11-25_cls_5B_1").stu1, "A");
  assert.equal(db.store.get(`${S}/leave_excusals/lv1`).state, "reverted");
});

test("an approved leave with no absences records zero; a pending one writes nothing at all", async () => {
  const db = fakeDb(seed(leave({ from: "2026-11-26", to: "2026-11-27" })));
  await reconcileLeave(db, "S1", "lv1");
  assert.equal(db.store.get(`${S}/student_leaves/lv1`).excusedMarks, 0);
  assert.deepEqual(db.store.get(`${S}/leave_excusals/lv1`).changes, []);

  const idle = fakeDb(seed(leave({ status: "Pending" })));
  await reconcileLeave(idle, "S1", "lv1");
  assert.deepEqual(idle.writes, []);
});
