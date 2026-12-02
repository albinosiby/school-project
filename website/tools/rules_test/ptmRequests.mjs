// Meeting requests (ptm_requests, contract 13.7a): the parent asks one of the child's teachers, the teacher schedules,
// declines, cancels or completes; the parent cancels or records the join tap.
//   EMULATOR_PROJECT=demo-ptm-requests tools/emulator_exec.sh firestore "cd tools/rules_test && node ptmRequests.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, query, where, getDocs, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-ptm-requests',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const now = () => new Date().toISOString();
const future = Date.now() + 3 * 864e5;
const request = (id, extra = {}) => ({
  id, studentId: 'stu1', classId: 'cls_5B', studentName: 'Asha', teacherId: 'stf1', teacher: 'Ms Rao', parentUid: 'p1', parentName: 'Mrs Iyer',
  mode: 'Virtual', agenda: 'Maths progress', preferred: 'Weekdays after 3 pm', status: 'Requested', requestedAt: now(), updatedAt: now(), updatedBy: 'p1', ...extra,
});
const REQ = 'ptr_p1_1764600000000', SCHED = 'ptr_p1_1764600000001', OTHER = 'ptr_p2_1764600000002', DONE = 'ptr_p1_1764600000003';
const scheduled = (id, extra = {}) => request(id, {
  status: 'Scheduled', mode: 'In-Person', start: new Date(future).toISOString(), startMs: future, mins: 20, room: 'Room 4', link: '', note: '', scheduledAt: now(), ...extra,
});
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], classIds: ['cls_5B'] },
      'users/p2': { role: 'parent', schoolId: 'S1', studentIds: ['stu2'], classIds: ['cls_6A'] },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf1' },
      'users/t2': { role: 'teacher', schoolId: 'S1', staffId: 'stf2' },
      'users/a1': { role: 'admin', schoolId: 'S1' },
      'platform_schools/S1': { status: 'active' },
      [`${S}/students/stu1`]: { name: 'Asha', classId: 'cls_5B', guardianUids: ['p1'] },
      [`${S}/students/stu2`]: { name: 'Ravi', classId: 'cls_6A', guardianUids: ['p2'] },
      [`${S}/classes/cls_5B`]: { classTeacherId: 'stf1' },
      [`${S}/classes/cls_6A`]: { classTeacherId: 'stf2' },
      [`${S}/ptm_requests/${REQ}`]: request(REQ),
      [`${S}/ptm_requests/${SCHED}`]: scheduled(SCHED),
      [`${S}/ptm_requests/${OTHER}`]: request(OTHER, { studentId: 'stu2', classId: 'cls_6A', parentUid: 'p2', teacherId: 'stf2', teacher: 'Mr Das' }),
      [`${S}/ptm_requests/${DONE}`]: scheduled(DONE, { status: 'Completed', minutes: 'Good progress' }),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const rq = (uid, id) => doc(fs(uid), `${S}/ptm_requests/${id}`);

  // ---- parent: create ---------------------------------------------------------------------------------------------
  const NEW = 'ptr_p1_1764600000100';
  await check('parent requests a meeting for own child', assertSucceeds(setDoc(rq('p1', NEW), request(NEW))));
  const NEW2 = 'ptr_p1_1764600000101';
  const noPref = request(NEW2); delete noPref.preferred;
  await check('preferred times are optional', assertSucceeds(setDoc(rq('p1', NEW2), noPref)));
  const bad = 'ptr_p1_1764600000102';
  await check('another child is refused', assertFails(setDoc(rq('p1', bad), request(bad, { studentId: 'stu2', classId: 'cls_6A' }))));
  await check('a wrong class is refused', assertFails(setDoc(rq('p1', bad), request(bad, { classId: 'cls_6A' }))));
  await check('another parent uid is refused', assertFails(setDoc(rq('p1', bad), request(bad, { parentUid: 'p2' }))));
  await check('an id of another uid is refused', assertFails(setDoc(rq('p1', 'ptr_p2_1764600000102'), request('ptr_p2_1764600000102'))));
  await check('the parent cannot create it Scheduled', assertFails(setDoc(rq('p1', bad), request(bad, { status: 'Scheduled' }))));
  await check('the parent cannot set the time', assertFails(setDoc(rq('p1', bad), request(bad, { startMs: future }))));
  await check('an empty agenda is refused', assertFails(setDoc(rq('p1', bad), request(bad, { agenda: '' }))));
  await check('an unknown mode is refused', assertFails(setDoc(rq('p1', bad), request(bad, { mode: 'Phone' }))));
  await check('a long preferred text is refused', assertFails(setDoc(rq('p1', bad), request(bad, { preferred: 'x'.repeat(201) }))));

  // ---- reads ---------------------------------------------------------------------------------------------------------
  await check('parent reads own child requests', assertSucceeds(getDocs(query(collection(fs('p1'), `${S}/ptm_requests`), where('studentId', '==', 'stu1')))));
  await check('parent cannot read another child', assertFails(getDoc(rq('p1', OTHER))));
  await check('teacher reads own requests', assertSucceeds(getDocs(query(collection(fs('t1'), `${S}/ptm_requests`), where('teacherId', '==', 'stf1')))));
  await check('teacher cannot read another teacher\'s request', assertFails(getDoc(rq('t1', OTHER))));

  // ---- teacher: schedule ---------------------------------------------------------------------------------------------
  const sched = (extra = {}) => ({
    status: 'Scheduled', mode: 'Virtual', start: new Date(future).toISOString(), startMs: future, mins: 30, room: '',
    link: 'https://meet.google.com/abc-defg-hij', note: 'See you then', scheduledAt: now(), updatedAt: now(), updatedBy: 't1', ...extra,
  });
  await check('online without a Meet link is refused', assertFails(updateDoc(rq('t1', REQ), sched({ link: '' }))));
  await check('a non-Meet link is refused', assertFails(updateDoc(rq('t1', REQ), sched({ link: 'https://evil.example.com/meet.google.com/x' }))));
  await check('a past time is refused', assertFails(updateDoc(rq('t1', REQ), sched({ startMs: Date.now() - 60e3 }))));
  await check('a 3-hour meeting is refused', assertFails(updateDoc(rq('t1', REQ), sched({ mins: 180 }))));
  await check('in person without a room is refused', assertFails(updateDoc(rq('t1', REQ), sched({ mode: 'In-Person', link: '', room: '' }))));
  await check('the teacher cannot change the agenda', assertFails(updateDoc(rq('t1', REQ), sched({ agenda: 'Other' }))));
  await check('another teacher cannot schedule it', assertFails(updateDoc(rq('t2', REQ), sched({ updatedBy: 't2' }))));
  await check('the parent cannot schedule it', assertFails(updateDoc(rq('p1', REQ), sched({ updatedBy: 'p1' }))));
  await check('teacher schedules online with a Meet link', assertSucceeds(updateDoc(rq('t1', REQ), sched())));
  await check('teacher reschedules in person', assertSucceeds(updateDoc(rq('t1', REQ), sched({ mode: 'In-Person', room: 'Staff room', link: '', startMs: future + 3600e3 }))));
  await check('a completed meeting cannot be rescheduled', assertFails(updateDoc(rq('t1', DONE), sched())));

  // ---- teacher: decline / cancel / complete -------------------------------------------------------------------------
  const D1 = 'ptr_p1_1764600000200';
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `${S}/ptm_requests/${D1}`), request(D1)));
  await check('decline needs a reason', assertFails(updateDoc(rq('t1', D1), { status: 'Declined', declineReason: '', declinedAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('teacher declines with a reason', assertSucceeds(updateDoc(rq('t1', D1), { status: 'Declined', declineReason: 'On leave this week', declinedAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('a scheduled meeting cannot be declined', assertFails(updateDoc(rq('t1', SCHED), { status: 'Declined', declineReason: 'x', declinedAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('cancel needs a reason', assertFails(updateDoc(rq('t1', SCHED), { status: 'Cancelled', cancelledBy: 'teacher', cancelReason: '', cancelledAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('the teacher cannot cancel as the parent', assertFails(updateDoc(rq('t1', SCHED), { status: 'Cancelled', cancelledBy: 'parent', cancelReason: 'x', cancelledAt: now(), updatedAt: now(), updatedBy: 't1' })));
  const C1 = 'ptr_p1_1764600000201';
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `${S}/ptm_requests/${C1}`), scheduled(C1)));
  await check('teacher cancels a scheduled meeting with a reason', assertSucceeds(updateDoc(rq('t1', C1), { status: 'Cancelled', cancelledBy: 'teacher', cancelReason: 'Unwell', cancelledAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('teacher marks a meeting done with notes', assertSucceeds(updateDoc(rq('t1', SCHED), { status: 'Completed', minutes: 'Agreed on extra practice', completedAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('a request cannot be completed before it is scheduled', assertFails(updateDoc(rq('t1', NEW2), { status: 'Completed', completedAt: now(), updatedAt: now(), updatedBy: 't1' })));
  await check('teachers cannot delete requests', assertFails(deleteDoc(rq('t1', NEW2))));

  // ---- teacher: schedule without a request ----------------------------------------------------------------------
  const tId = 'ptr_stf1_1764600000400';
  const direct = (extra = {}) => ({
    id: tId, studentId: 'stu1', classId: 'cls_5B', studentName: 'Asha', teacherId: 'stf1', teacher: 'Ms Rao', parentUid: '', parentName: '',
    mode: 'In-Person', agenda: 'Term progress', status: 'Scheduled', start: new Date(future).toISOString(), startMs: future, mins: 20,
    room: 'Room 4', link: '', note: '', requestedBy: 'teacher', requestedAt: now(), scheduledAt: now(), updatedAt: now(), updatedBy: 't1', ...extra,
  });
  await check('teacher cannot schedule for a class they do not teach', assertFails(setDoc(rq('t1', tId), direct({ studentId: 'stu2', classId: 'cls_6A' }))));
  await check('teacher cannot schedule as another teacher', assertFails(setDoc(rq('t2', tId), direct({ updatedBy: 't2' }))));
  await check('a direct meeting must be Scheduled', assertFails(setDoc(rq('t1', tId), direct({ status: 'Requested' }))));
  await check('a direct meeting needs a future time', assertFails(setDoc(rq('t1', tId), direct({ startMs: Date.now() - 60e3 }))));
  await check('a direct online meeting needs a Meet link', assertFails(setDoc(rq('t1', tId), direct({ mode: 'Virtual', room: '' }))));
  await check('a direct meeting cannot name a parent uid', assertFails(setDoc(rq('t1', tId), direct({ parentUid: 'p1' }))));
  await check('a parent cannot create a teacher meeting', assertFails(setDoc(rq('p1', tId), direct())));
  await check('teacher schedules a meeting with own student\'s parents', assertSucceeds(setDoc(rq('t1', tId), direct())));
  await check('the parent sees and can cancel it', assertSucceeds(updateDoc(rq('p1', tId), { status: 'Cancelled', cancelledBy: 'parent', cancelledAt: now(), updatedAt: now(), updatedBy: 'p1' })));

  // ---- parent: cancel / join ----------------------------------------------------------------------------------------
  const cancel = { status: 'Cancelled', cancelledBy: 'parent', cancelledAt: now(), updatedAt: now(), updatedBy: 'p1' };
  await check('parent cancels a pending request', assertSucceeds(updateDoc(rq('p1', NEW), cancel)));
  const J1 = 'ptr_p1_1764600000300';
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `${S}/ptm_requests/${J1}`), scheduled(J1, { mode: 'Virtual', room: '', link: 'https://meet.google.com/abc-defg-hij' })));
  await check('parent records the join tap', assertSucceeds(updateDoc(rq('p1', J1), { joinedAt: now(), updatedAt: now(), updatedBy: 'p1' })));
  await check('parent cannot move the time', assertFails(updateDoc(rq('p1', J1), { startMs: future + 864e5, updatedAt: now(), updatedBy: 'p1' })));
  await check('parent cannot cancel as the teacher', assertFails(updateDoc(rq('p1', J1), { ...cancel, cancelledBy: 'teacher' })));
  await check('parent cancels a scheduled meeting', assertSucceeds(updateDoc(rq('p1', J1), cancel)));
  await check('a cancelled meeting cannot be re-opened by the parent', assertFails(updateDoc(rq('p1', J1), { status: 'Requested', updatedAt: now(), updatedBy: 'p1' })));
  await check('another parent cannot cancel', assertFails(updateDoc(rq('p2', NEW2), { ...cancel, updatedBy: 'p2' })));
  await check('parents cannot delete requests', assertFails(deleteDoc(rq('p1', NEW2))));
  await check('admin can do everything', assertSucceeds(updateDoc(rq('a1', NEW2), { status: 'Cancelled', cancelledBy: 'school', cancelReason: 'Holiday', updatedAt: now(), updatedBy: 'a1' })));

  assert.ok(checks > 40);
  console.log(`\n${checks} checks passed`);
} finally {
  await env.cleanup();
}
