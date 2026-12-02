// Medical / leave slips (student_leaves.attachment + Storage leave-slips), the server-owned leave_excusals, and the
// teacher's own PTM slots and booking cancellations (ptm_slots / ptm_bookings, contract 13.7).
//   EMULATOR_PROJECT=demo-leave-ptm tools/emulator_exec.sh firestore,storage "cd tools/rules_test && node leaveSlipsPtm.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, setLogLevel } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-leave-ptm',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  storage: { ...host('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:9199'), rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const future = Date.now() + 7 * 864e5;
const stamp = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`; };
const slotId = (staff, ms) => `pts_${staff}_${stamp(ms)}`;
const BOOKED = slotId('stf1', future), OPEN = slotId('stf1', future + 3600e3), CANCELLED = slotId('stf1', future + 7200e3), OTHER = slotId('stf2', future);
const slot = (teacherId, ms, extra = {}) => ({ teacherId, teacher: teacherId === 'stf1' ? 'Ms Rao' : 'Mr Das', start: new Date(ms).toISOString(), startMs: ms, mins: 15, modes: ['In-Person'], room: 'Room 4', link: '', booked: false, ...extra });
const booking = (id, ms, extra = {}) => ({
  slotId: id, teacherId: 'stf1', teacher: 'Ms Rao', studentId: 'stu1', classId: 'cls_5B', studentName: 'Asha', parentUid: 'p1', parentName: 'Mrs Iyer',
  mode: 'In-Person', agenda: 'Maths', start: new Date(ms).toISOString(), startMs: ms, mins: 15, room: 'Room 4', link: '', status: 'Scheduled', bookedAt: '2026-11-27T10:00:00Z', ...extra,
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
      [`${S}/leave_excusals/lv0`]: { leaveId: 'lv0', studentId: 'stu1', state: 'applied', changes: [] },
      [`${S}/ptm_slots/${BOOKED}`]: slot('stf1', future, { booked: true }),
      [`${S}/ptm_bookings/${BOOKED}`]: booking(BOOKED, future),
      [`${S}/ptm_slots/${OPEN}`]: slot('stf1', future + 3600e3),
      [`${S}/ptm_slots/${CANCELLED}`]: slot('stf1', future + 7200e3),
      [`${S}/ptm_bookings/${CANCELLED}`]: booking(CANCELLED, future + 7200e3, { status: 'Cancelled', cancelledBy: 'parent' }),
      [`${S}/ptm_slots/${OTHER}`]: slot('stf2', future),
      [`${S}/ptm_bookings/${OTHER}`]: booking(OTHER, future, { teacherId: 'stf2', teacher: 'Mr Das' }),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();

  // ---- student_leaves.attachment -------------------------------------------------------------------------------
  const filePath = `${S}/leave-slips/cls_5B/stu1/1700000000000_slip.pdf`;
  const att = (extra = {}) => ({ name: 'slip.pdf', url: 'https://firebasestorage.googleapis.com/v0/b/x/o/slip?alt=media&token=t', path: filePath, type: 'application/pdf', size: 2048, ...extra });
  const leave = (extra = {}) => ({ studentId: 'stu1', classId: 'cls_5B', parentUid: 'p1', from: '2026-11-30', to: '2026-12-01', reason: 'Fever', cat: 'medical', type: 'Medical Leave', status: 'Pending', attachmentName: 'slip.pdf', attachment: att(), ...extra });
  const putLeave = (uid, id, data) => setDoc(doc(fs(uid), `${S}/student_leaves/${id}`), data);
  await check('guardian sends a leave with the uploaded slip', assertSucceeds(putLeave('p1', 'lv1', leave())));
  const plain = leave(); delete plain.attachment; delete plain.attachmentName;
  await check('a leave without a file still works', assertSucceeds(putLeave('p1', 'lv2', plain)));
  await check('a file in another child\'s folder is refused', assertFails(putLeave('p1', 'lv3', leave({ attachment: att({ path: `${S}/leave-slips/cls_6A/stu2/1700000000000_slip.pdf` }) }))));
  await check('a file outside the leave-slips folder is refused', assertFails(putLeave('p1', 'lv3', leave({ attachment: att({ path: `${S}/homework/hw1/stu1/1700000000000_slip.pdf` }) }))));
  await check('other file types are refused', assertFails(putLeave('p1', 'lv3', leave({ attachment: att({ type: 'text/html' }) }))));
  await check('files above 10 MB are refused', assertFails(putLeave('p1', 'lv3', leave({ attachment: att({ size: 10 * 1024 * 1024 + 1 }) }))));
  await check('extra attachment fields are refused', assertFails(putLeave('p1', 'lv3', leave({ attachment: att({ public: true }) }))));
  await check('a non-https url is refused', assertFails(putLeave('p1', 'lv3', leave({ attachment: att({ url: 'javascript:alert(1)' }) }))));
  await check('the parent cannot write the excusal count', assertFails(putLeave('p1', 'lv3', leave({ excusedMarks: 3 }))));

  // ---- leave_excusals: server-owned --------------------------------------------------------------------------------
  const exc = (uid) => doc(fs(uid), `${S}/leave_excusals/lv0`);
  await check('a parent cannot read the excusal record', assertFails(getDoc(exc('p1'))));
  await check('a teacher cannot write the excusal record', assertFails(setDoc(exc('t1'), { state: 'reverted', changes: [] })));
  await check('the admin cannot write the excusal record', assertFails(setDoc(exc('a1'), { state: 'reverted', changes: [] })));
  await check('the admin can read the excusal record', assertSucceeds(getDoc(exc('a1'))));

  // ---- Storage leave-slips ------------------------------------------------------------------------------------------
  const st = (uid) => { const s = env.authenticatedContext(uid).storage(); s.setMaxUploadRetryTime(1500); return s; };
  const up = (uid, path, mime = 'application/pdf', bytes = new Uint8Array([1, 2, 3])) => uploadBytes(ref(st(uid), path), bytes, { contentType: mime });
  await check('guardian uploads a PDF slip', assertSucceeds(up('p1', filePath)));
  await check('guardian uploads a photo slip', assertSucceeds(up('p1', `${S}/leave-slips/cls_5B/stu1/1700000000001_photo.jpg`, 'image/jpeg')));
  await check('another parent cannot upload into this child\'s folder', assertFails(up('p2', `${S}/leave-slips/cls_5B/stu1/1700000000002_x.pdf`)));
  await check('a class the child is not in is refused', assertFails(up('p1', `${S}/leave-slips/cls_9Z/stu1/1700000000003_x.pdf`)));
  await check('other types are refused', assertFails(up('p1', `${S}/leave-slips/cls_5B/stu1/1700000000004_x.html`, 'text/html')));
  await check('files above 10 MB are refused', assertFails(up('p1', `${S}/leave-slips/cls_5B/stu1/1700000000005_big.pdf`, 'application/pdf', new Uint8Array(10 * 1024 * 1024 + 1))));
  await check('the class teacher reads the slip', assertSucceeds(getBytes(ref(st('t1'), filePath))));
  await check('the office reads the slip', assertSucceeds(getBytes(ref(st('a1'), filePath))));
  await check('the guardian reads the slip', assertSucceeds(getBytes(ref(st('p1'), filePath))));
  await check('another teacher cannot read it', assertFails(getBytes(ref(st('t2'), filePath))));
  await check('another parent cannot read it', assertFails(getBytes(ref(st('p2'), filePath))));

  // ---- teacher PTM slots -------------------------------------------------------------------------------------------
  const at = future + 86400e3;
  const newSlot = (extra = {}) => ({ id: slotId('stf1', at), ...slot('stf1', at), updatedAt: '2026-11-27T10:00:00Z', updatedBy: 't1', _o: 1, ...extra });
  const putSlot = (uid, id, data) => setDoc(doc(fs(uid), `${S}/ptm_slots/${id}`), data);
  await check('a teacher publishes an own open slot', assertSucceeds(putSlot('t1', slotId('stf1', at), newSlot())));
  await check('a slot for another teacher is refused', assertFails(putSlot('t1', slotId('stf2', at + 60e3), newSlot({ teacherId: 'stf2', id: slotId('stf2', at + 60e3) }))));
  await check('an id that is not pts_{own staffId}_{stamp} is refused', assertFails(putSlot('t1', 'pts_stf1_x', newSlot({ id: 'pts_stf1_x' }))));
  await check('a slot created as booked is refused', assertFails(putSlot('t1', slotId('stf1', at + 120e3), newSlot({ booked: true }))));
  await check('a slot in the past is refused', assertFails(putSlot('t1', slotId('stf1', Date.now() - 864e5), newSlot({ startMs: Date.now() - 864e5 }))));
  await check('a slot with an unknown mode is refused', assertFails(putSlot('t1', slotId('stf1', at + 180e3), newSlot({ modes: ['Phone'] }))));
  await check('a slot of 3 hours is refused', assertFails(putSlot('t1', slotId('stf1', at + 240e3), newSlot({ mins: 180 }))));
  await check('extra fields on a slot are refused', assertFails(putSlot('t1', slotId('stf1', at + 300e3), newSlot({ studentId: 'stu1' }))));
  await check('a teacher cannot edit a slot (withdraw and publish again)', assertFails(updateDoc(doc(fs('t1'), `${S}/ptm_slots/${OPEN}`), { room: 'Hall' })));
  await check('a parent cannot publish slots', assertFails(putSlot('p1', slotId('stf1', at + 360e3), newSlot())));

  const slotRef = (uid, id) => doc(fs(uid), `${S}/ptm_slots/${id}`);
  await check('a slot with a scheduled meeting cannot be withdrawn', assertFails(deleteDoc(slotRef('t1', BOOKED))));
  await check('another teacher\'s slot cannot be withdrawn', assertFails(deleteDoc(slotRef('t1', OTHER))));
  await check('an open slot is withdrawn', assertSucceeds(deleteDoc(slotRef('t1', OPEN))));
  await check('a slot whose booking was cancelled is withdrawn', assertSucceeds(deleteDoc(slotRef('t1', CANCELLED))));

  // ---- teacher cancels a booking ------------------------------------------------------------------------------------
  const cancel = (extra = {}) => ({ status: 'Cancelled', cancelledBy: 'teacher', cancelReason: 'Exam duty', cancelledAt: '2026-11-27T10:00:00Z', updatedAt: '2026-11-27T10:00:00Z', updatedBy: 't1', ...extra });
  const bk = (uid, id) => doc(fs(uid), `${S}/ptm_bookings/${id}`);
  await check('a cancellation without a reason is refused', assertFails(updateDoc(bk('t1', BOOKED), cancel({ cancelReason: '' }))));
  await check('a teacher cannot cancel as the school', assertFails(updateDoc(bk('t1', BOOKED), cancel({ cancelledBy: 'school' }))));
  await check('a teacher cannot change other booking fields', assertFails(updateDoc(bk('t1', BOOKED), cancel({ agenda: 'changed' }))));
  await check('a teacher cannot mark the booking attended', assertFails(updateDoc(bk('t1', BOOKED), { status: 'Attended', updatedAt: 'x', updatedBy: 't1' })));
  await check('a teacher cannot cancel another teacher\'s booking', assertFails(updateDoc(bk('t1', OTHER), cancel())));
  await check('the teacher cancels a booking on their own slot with a reason', assertSucceeds(updateDoc(bk('t1', BOOKED), cancel())));
  await check('a cancelled booking cannot be cancelled again', assertFails(updateDoc(bk('t1', BOOKED), cancel({ cancelReason: 'again' }))));
  await check('the freed slot can be booked again by a parent', assertSucceeds(setDoc(bk('p1', BOOKED), booking(BOOKED, future, { parentUid: 'p1' }))));

  assert.equal(checks, 46);
  console.log(`${checks} leave slip / PTM checks passed`);
} finally {
  await env.cleanup();
}
