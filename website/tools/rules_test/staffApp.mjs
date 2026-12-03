// Edvio Staff app (contract 17): office staff (role staff) and bus helpers (role attendant) read their own inbox rows in
// stf_notifications and may only mark them read; nobody else reads them. Also the app's everyday writes per role.
//   EMULATOR_PROJECT=demo-staff-app tools/emulator_exec.sh firestore "cd tools/rules_test && node staffApp.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, query, where, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-staff-app',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const DAY = '2026-12-02';
const row = (uid, extra = {}) => ({ uid, type: 'leave', title: 'Leave approved', body: 'Casual · 2026-12-08', route: '/leave', read: false, at: '2026-12-02T10:00:00.000Z', ord: 1, ...extra });
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/o1': { role: 'staff', schoolId: 'S1', staffId: 'stf_o1', staffRole: 'office_staff', name: 'Meera' },
      'users/o2': { role: 'staff', schoolId: 'S1', staffId: 'stf_o2', staffRole: 'accountant', name: 'Arun' },
      'users/h1': { role: 'attendant', schoolId: 'S1', staffId: 'stf_h1', crewId: 'crw_002', staffRole: 'helper', name: 'Sunita' },
      'users/d1': { role: 'driver', schoolId: 'S1', staffId: 'stf_d1', crewId: 'crw_001', name: 'Rajesh' },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf_t1' },
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'] },
      'users/a1': { role: 'admin', schoolId: 'S1' },
      'users/x1': { role: 'staff', schoolId: 'S2', staffId: 'stf_x1' },
      [`${S}/tr_crew/crw_001`]: { name: 'Rajesh', role: 'driver', busId: 'bus_01', status: 'Active', authUid: 'd1' },
      [`${S}/tr_crew/crw_002`]: { name: 'Sunita', role: 'attendant', busId: 'bus_01', status: 'Active', authUid: 'h1' },
      [`${S}/tr_buses/bus_01`]: { number: '14', regNo: 'DL-01-AB-4092', routeName: 'Route 4B', driverId: 'crw_001', attendantId: 'crw_002' },
      [`${S}/students/stu1`]: { name: 'Asha', classId: 'cls_5B', busId: 'bus_01' },
      [`${S}/stf_notifications/n_o1`]: row('o1'),
      [`${S}/stf_notifications/n_o2`]: row('o2'),
      [`${S}/stf_notifications/n_h1`]: row('h1', { type: 'notice', route: '/notices/c1', noticeId: 'c1' }),
      [`${S}/staff/stf_o1`]: { name: 'Meera', staffRole: 'office_staff', empId: 'EMP-1' },
      [`${S}/set_leave_policy/policy`]: { checkInBy: '08:15', types: [{ id: 'CL', name: 'Casual (CL)', total: 12 }] },
      [`${S}/com_notices/c1`]: { title: 'Staff meeting', status: 'Published', audience: 'All Staff' },
      [`${S}/staff_self/stf_h1`]: { version: 2, name: 'Sunita', empId: 'EMP-7' },
      [`${S}/staff_self/stf_d1`]: { version: 2, name: 'Rajesh', empId: 'EMP-8', teaching: { licenseNumber: 'DL-1' } },
      [`${S}/staff_self/stf_o1`]: { version: 2, name: 'Meera', empId: 'EMP-1' },
      [`${S}/staff_hr_photos/stf_d1`]: { image: 'data:image/jpeg;base64,AA==' },
      [`${S}/staff_hr_photos/stf_h1`]: { image: 'data:image/jpeg;base64,AA==' },
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const n = (uid, id) => doc(fs(uid), `${S}/stf_notifications/${id}`);
  const mine = (uid) => getDocs(query(collection(fs(uid), `${S}/stf_notifications`), where('uid', '==', uid)));

  // ---- the inbox ------------------------------------------------------------------------------------------------------
  await check('office staff reads own row', assertSucceeds(getDoc(n('o1', 'n_o1'))));
  await check('office staff lists own rows', assertSucceeds(mine('o1')));
  await check('bus helper lists own rows', assertSucceeds(mine('h1')));
  await check('office staff cannot read a colleague\'s row', assertFails(getDoc(n('o1', 'n_o2'))));
  await check('listing without the uid filter is refused', assertFails(getDocs(collection(fs('o1'), `${S}/stf_notifications`))));
  for (const who of ['d1', 't1', 'p1', 'x1']) await check(`${who} cannot read a staff row`, assertFails(getDoc(n(who, 'n_o1'))));
  await check('mark own row read', assertSucceeds(updateDoc(n('o1', 'n_o1'), { read: true, updatedAt: '2026-12-02T11:00:00.000Z', updatedBy: 'o1' })));
  await check('helper marks own row read', assertSucceeds(updateDoc(n('h1', 'n_h1'), { read: true })));
  await check('cannot mark it unread again', assertFails(updateDoc(n('o1', 'n_o1'), { read: false })));
  await check('cannot rewrite the title', assertFails(updateDoc(n('o2', 'n_o2'), { read: true, title: 'Leave approved!!' })));
  await check('cannot mark a colleague\'s row', assertFails(updateDoc(n('o1', 'n_o2'), { read: true })));
  await check('staff cannot create inbox rows', assertFails(setDoc(n('o1', 'fake'), row('o1'))));
  await check('helper cannot create inbox rows', assertFails(setDoc(n('h1', 'fake'), row('h1'))));
  await check('staff cannot delete inbox rows', assertFails(deleteDoc(n('o1', 'n_o1'))));
  await check('admin reads the inbox rows', assertSucceeds(getDoc(n('a1', 'n_o2'))));

  // ---- office staff: the app's own records --------------------------------------------------------------------------
  const o = fs('o1');
  await check('office staff reads own directory record', assertSucceeds(getDoc(doc(o, `${S}/staff/stf_o1`))));
  await check('office staff reads the leave policy', assertSucceeds(getDoc(doc(o, `${S}/set_leave_policy/policy`))));
  await check('office staff reads a published staff notice', assertSucceeds(getDoc(doc(o, `${S}/com_notices/c1`))));
  await check('office staff checks in', assertSucceeds(setDoc(doc(o, `${S}/staff_attendance/${DAY}_stf_o1`),
    { staffId: 'stf_o1', teacherId: 'stf_o1', date: DAY, in: '08:02', out: null, status: 'Present', note: '', source: 'app', updatedAt: 'x', updatedBy: 'o1' })));
  await check('office staff cannot check in for a colleague', assertFails(setDoc(doc(o, `${S}/staff_attendance/${DAY}_stf_o2`),
    { staffId: 'stf_o2', teacherId: 'stf_o2', date: DAY, in: '08:02', status: 'Present', source: 'app' })));
  await check('office staff cannot read the bus roster', assertFails(getDoc(doc(o, `${S}/students/stu1`))));

  // ---- bus helper: transport records of own bus ---------------------------------------------------------------------
  const h = fs('h1');
  await check('helper reads own bus', assertSucceeds(getDoc(doc(h, `${S}/tr_buses/bus_01`))));
  await check('helper reads a student on the bus', assertSucceeds(getDoc(doc(h, `${S}/students/stu1`))));
  await check('helper checks in on crew attendance', assertSucceeds(setDoc(doc(h, `${S}/tr_crew_attendance/${DAY}_crw_002`),
    { crewId: 'crw_002', name: 'Sunita', role: 'attendant', busId: 'bus_01', date: DAY, in: '06:20', out: null, status: 'Present', source: 'app' })));
  await check('helper reads a published staff notice', assertSucceeds(getDoc(doc(h, `${S}/com_notices/c1`))));

  // ---- own HR card (staff_self) for crew ---------------------------------------------------------------------------
  await check('helper reads own HR card', assertSucceeds(getDoc(doc(h, `${S}/staff_self/stf_h1`))));
  await check('driver reads own HR card', assertSucceeds(getDoc(doc(fs('d1'), `${S}/staff_self/stf_d1`))));
  await check('helper cannot read the driver\'s HR card', assertFails(getDoc(doc(h, `${S}/staff_self/stf_d1`))));
  await check('driver cannot read office staff HR card', assertFails(getDoc(doc(fs('d1'), `${S}/staff_self/stf_o1`))));
  await check('crew cannot write own HR card', assertFails(setDoc(doc(fs('d1'), `${S}/staff_self/stf_d1`), { version: 2, name: 'X' })));

  await check('driver reads own photo', assertSucceeds(getDoc(doc(fs('d1'), `${S}/staff_hr_photos/stf_d1`))));
  await check('helper cannot read the driver\'s photo', assertFails(getDoc(doc(h, `${S}/staff_hr_photos/stf_d1`))));
  await check('crew cannot change own photo', assertFails(setDoc(doc(fs('d1'), `${S}/staff_hr_photos/stf_d1`), { image: 'x' })));

  assert.ok(checks >= 36);
  console.log(`\n${checks} checks passed`);
} finally {
  await env.cleanup();
}
