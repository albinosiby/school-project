// Approved student leave -> excused attendance (DATA_CONTRACT 13.3).
// When a `student_leaves` request is Approved (any category: medical, family event, personal; an approved leave is an
// authorised absence, the same rule the teacher app applies when it pre-fills new registers with E), the student's
// `A` marks in the class's `ops_attendance` registers within the leave's dates become `E`. When the approval is
// reverted (back to Pending, Rejected, or the request deleted), exactly those marks go back to `A`, unless someone has
// changed them since. Changing the dates or class of an approved leave moves the excusal with it.
//
// What was changed is kept in the server-owned `leave_excusals/{leaveId}`
//   {leaveId, studentId, classId, from, to, state: "applied"|"reverted", changes: [{id, date, period, studentId, prev}], updatedAt}
// and the count on the leave (`excusedMarks`, `excusedAt`) so the apps can say what happened.
// Everything runs in one transaction that re-reads the leave, so it is idempotent: running it again changes nothing, and a
// mark a teacher set back to A after the excusal is left alone. The registers' `updatedAt` is not touched (the parent
// projection picks the day's latest register by it); the write itself makes `onAttendanceForParents` refresh par_attendance.
const { FieldValue } = require("firebase-admin/firestore");
const { logger } = require("firebase-functions/v2");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** at most this many days of registers per leave (one transaction reads one query per day) */
const MAX_DAYS = 93;

/** the days from..to (inclusive, ISO), capped at MAX_DAYS; a missing or earlier `to` means one day */
function leaveDays(from, to) {
  if (!DAY.test(String(from ?? ""))) return [];
  const end = DAY.test(String(to ?? "")) && to >= from ? to : from;
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`), e = Date.parse(`${end}T00:00:00Z`); t <= e && out.length < MAX_DAYS; t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const isApproved = (l) => !!l && l.deleted !== true && String(l.status ?? "").trim().toLowerCase() === "approved";

/** the student, class and days an approved leave excuses, else null */
function excusalTarget(leave) {
  if (!isApproved(leave) || typeof leave.studentId !== "string" || !leave.studentId || typeof leave.classId !== "string" || !leave.classId) return null;
  const days = leaveDays(leave.from, leave.to);
  return days.length ? { studentId: leave.studentId, classId: leave.classId, days } : null;
}

/** recorded changes still in force */
const appliedChanges = (record) => (record?.state === "applied" && Array.isArray(record.changes) ? record.changes.filter((c) => c && typeof c.id === "string" && c.studentId) : []);

/** Does this write of the leave possibly change the excusal? (skips the server's own `excusedMarks` write and edits of other fields) */
function relevantChange(before, after) {
  if (!isApproved(before) && !isApproved(after)) return false;
  if (!before || !after) return true;
  return isApproved(before) !== isApproved(after) || ["studentId", "classId", "from", "to"].some((k) => String(before[k] ?? "") !== String(after[k] ?? ""));
}

/**
 * Pure plan of one reconcile.
 *   leave      the request as it is now (null when deleted)
 *   record     leave_excusals doc (null when none)
 *   registers  ops_attendance docs ({id, ...data}) of the target class on the target days
 *   current    Map id -> doc data (or null) of every register in the record
 * Returns {writes: [{id, studentId, code}], changes, target, restored, excused}.
 */
function planExcusal({ leave, record, registers = [], current = new Map() }) {
  const target = excusalTarget(leave);
  const days = new Set(target?.days ?? []);
  const writes = [], changes = [];
  let restored = 0, excused = 0;
  for (const c of appliedChanges(record)) {
    if (target && c.studentId === target.studentId && days.has(c.date)) { changes.push(c); continue; }
    const doc = current.get(c.id);
    // put back only what is still our E; a mark someone changed since stays as they set it
    if (doc && doc.deleted !== true && doc.marks?.[c.studentId] === "E") { writes.push({ id: c.id, studentId: c.studentId, code: c.prev === "L" ? "L" : "A" }); restored++; }
  }
  if (target) {
    const seen = new Set(changes.map((c) => c.id));
    for (const r of registers) {
      // a register already excused once is not touched again (a teacher may have set the mark back on purpose)
      if (seen.has(r.id) || r.deleted === true || r.classId !== target.classId || !days.has(r.date) || r.marks?.[target.studentId] !== "A") continue;
      seen.add(r.id);
      writes.push({ id: r.id, studentId: target.studentId, code: "E" });
      changes.push({ id: r.id, date: r.date, period: r.period ?? null, studentId: target.studentId, prev: "A" });
      excused++;
    }
    changes.sort((a, b) => a.date.localeCompare(b.date) || String(a.period ?? "").localeCompare(String(b.period ?? ""), undefined, { numeric: true }) || a.id.localeCompare(b.id));
  }
  return { writes, changes, target, restored, excused };
}

const sameChanges = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** Reconciles the attendance of one leave in a transaction; returns the plan (for logs and tests). */
async function reconcileLeave(db, sid, leaveId, now = () => new Date().toISOString()) {
  const school = db.collection("schools").doc(sid);
  const leaveRef = school.collection("student_leaves").doc(leaveId);
  const recordRef = school.collection("leave_excusals").doc(leaveId);
  const att = school.collection("ops_attendance");
  return db.runTransaction(async (tx) => {
    const [ls, rs] = [await tx.get(leaveRef), await tx.get(recordRef)];
    const leave = ls.exists ? ls.data() : null, record = rs.exists ? rs.data() : null;
    const target = excusalTarget(leave);
    const registers = [];
    if (target) {
      for (const day of target.days) {
        const q = await tx.get(att.where("classId", "==", target.classId).where("date", "==", day));
        for (const d of q.docs) registers.push({ ...d.data(), id: d.id });
      }
    }
    const current = new Map(registers.map((r) => [r.id, r]));
    const missing = [...new Set(appliedChanges(record).map((c) => c.id))].filter((id) => !current.has(id));
    for (const id of missing) { const s = await tx.get(att.doc(id)); current.set(id, s.exists ? { ...s.data(), id } : null); }

    const plan = planExcusal({ leave, record, registers, current });
    // one write per register: the whole marks map as read in this transaction, with this student's code changed
    const byDoc = new Map();
    for (const w of plan.writes) {
      const marks = byDoc.get(w.id) ?? { ...(current.get(w.id)?.marks ?? {}) };
      marks[w.studentId] = w.code;
      byDoc.set(w.id, marks);
    }
    for (const [id, marks] of byDoc) tx.update(att.doc(id), { marks });

    const state = plan.target ? "applied" : "reverted";
    if (!record ? plan.target : record.state !== state || !sameChanges(record.changes, plan.changes)) {
      tx.set(recordRef, {
        leaveId, studentId: plan.target?.studentId ?? record?.studentId ?? leave?.studentId ?? "", classId: plan.target?.classId ?? record?.classId ?? leave?.classId ?? "",
        from: leave?.from ?? record?.from ?? "", to: leave?.to ?? leave?.from ?? record?.to ?? "", state, changes: plan.changes, updatedAt: now(), updatedBy: "functions",
      });
    }
    if (leave) {
      if (plan.target && leave.excusedMarks !== plan.changes.length) tx.update(leaveRef, { excusedMarks: plan.changes.length, excusedAt: now() });
      else if (!plan.target && (leave.excusedMarks !== undefined || leave.excusedAt !== undefined)) tx.update(leaveRef, { excusedMarks: FieldValue.delete(), excusedAt: FieldValue.delete() });
    }
    return plan;
  });
}

module.exports = ({ db }) => ({
  onStudentLeaveExcusal: onDocumentWritten("schools/{sid}/student_leaves/{id}", async (e) => {
    const before = e.data?.before?.data(), after = e.data?.after?.data();
    if (!relevantChange(before, after)) return;
    try {
      const plan = await reconcileLeave(db, e.params.sid, e.params.id);
      if (plan.excused || plan.restored) logger.info("student leave excusal", { sid: e.params.sid, leaveId: e.params.id, excused: plan.excused, restored: plan.restored, applied: plan.changes.length });
    } catch (err) {
      logger.error("onStudentLeaveExcusal failed", { params: e.params, err: String(err?.stack ?? err) });
    }
  }),
});
Object.assign(module.exports, { leaveDays, excusalTarget, planExcusal, relevantChange, reconcileLeave, MAX_DAYS });
