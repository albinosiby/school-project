// Role policies and salary (DATA_CONTRACT §19): set_role_policies is admin-only (staff get their own role fields in
// staff_self from the server), the salary area staff_payroll/** is server-only, each person reads only their own card,
// and the apps' check-in/out writes may carry earlyOut.
//   EMULATOR_PROJECT=demo-role-policies tools/emulator_exec.sh firestore "cd tools/rules_test && node rolePolicies.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-role-policies',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const DAY = '2026-12-02';
const policy = { designation: 'Electrician', checkIn: '09:00', checkOut: '17:00', leaveQuota: { CL: 8 }, updatedAt: 'x', updatedBy: 'a1' };
const card = (name) => ({ version: 3, name, timing: { checkIn: '09:00', checkOut: '17:00' }, leaveQuota: { CL: 8 }, salary: { monthlyPaise: 1700000, asOf: DAY, lastIncrement: null } });
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/o1': { role: 'staff', schoolId: 'S1', staffId: 'stf_o1', staffRole: 'office_staff', name: 'Ravi' },
      'users/h1': { role: 'attendant', schoolId: 'S1', staffId: 'stf_h1', crewId: 'crw_002', staffRole: 'helper', name: 'Sunita' },
      'users/d1': { role: 'driver', schoolId: 'S1', staffId: 'stf_d1', crewId: 'crw_001', name: 'Rajesh' },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf_t1', name: 'Fathima' },
      'users/a1': { role: 'admin', schoolId: 'S1' },
      [`${S}/tr_crew/crw_001`]: { name: 'Rajesh', role: 'driver', busId: 'bus_01', status: 'Active', authUid: 'd1' },
      [`${S}/tr_crew/crw_002`]: { name: 'Sunita', role: 'attendant', busId: 'bus_01', status: 'Active', authUid: 'h1' },
      [`${S}/set_role_policies/electrician`]: policy,
      [`${S}/set_role_policies/driver`]: { designation: 'Driver', checkIn: '06:30', checkOut: '18:00', leaveQuota: { Sick: 6 } },
      'staff_payroll/S1/roles/electrician': { designation: 'Electrician', baseSalaryPaise: 1500000 },
      'staff_payroll/S1/employees/stf_o1': { increments: [{ id: 'i1', amountPaise: 200000, effectiveFrom: '2026-11-01' }] },
      [`${S}/staff_self/stf_o1`]: card('Ravi'),
      [`${S}/staff_self/stf_t1`]: card('Fathima'),
      [`${S}/staff_self/stf_d1`]: card('Rajesh'),
      [`${S}/staff_self/stf_h1`]: card('Sunita'),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();

  // ---- set_role_policies: admins only ---------------------------------------------------------------------------------
  for (const who of ['o1', 't1', 'd1', 'h1']) {
    await check(`${who} cannot read a role policy`, assertFails(getDoc(doc(fs(who), `${S}/set_role_policies/electrician`))));
    await check(`${who} cannot list role policies`, assertFails(getDocs(collection(fs(who), `${S}/set_role_policies`))));
    await check(`${who} cannot write a role policy`, assertFails(setDoc(doc(fs(who), `${S}/set_role_policies/electrician`), policy)));
  }
  const a = fs('a1');
  await check('admin reads a role policy', assertSucceeds(getDoc(doc(a, `${S}/set_role_policies/electrician`))));
  await check('admin lists role policies', assertSucceeds(getDocs(collection(a, `${S}/set_role_policies`))));
  await check('admin saves a role policy', assertSucceeds(setDoc(doc(a, `${S}/set_role_policies/plumber`),
    { designation: 'Plumber', checkIn: '08:30', checkOut: '', leaveQuota: { CL: 6, ML: 5 }, updatedAt: 'x', updatedBy: 'a1' })));
  await check('admin updates a role policy', assertSucceeds(updateDoc(doc(a, `${S}/set_role_policies/plumber`), { checkOut: '16:30' })));
  await check('admin cannot save a bad time', assertFails(setDoc(doc(a, `${S}/set_role_policies/plumber`), { ...policy, checkIn: '9:00' })));
  await check('admin cannot save unknown keys', assertFails(setDoc(doc(a, `${S}/set_role_policies/plumber`), { ...policy, baseSalaryPaise: 1 })));
  await check('admin cannot save without a designation', assertFails(setDoc(doc(a, `${S}/set_role_policies/plumber`), { ...policy, designation: '' })));
  await check('admin deletes a role policy', assertSucceeds(deleteDoc(doc(a, `${S}/set_role_policies/plumber`))));

  // ---- staff_payroll: server only (salaries through manageStaffPayroll) -------------------------------------------------
  for (const who of ['o1', 't1', 'd1', 'h1', 'a1']) {
    await check(`${who} cannot read a role base salary`, assertFails(getDoc(doc(fs(who), 'staff_payroll/S1/roles/electrician'))));
    await check(`${who} cannot read increments`, assertFails(getDoc(doc(fs(who), 'staff_payroll/S1/employees/stf_o1'))));
    await check(`${who} cannot write a salary`, assertFails(setDoc(doc(fs(who), 'staff_payroll/S1/roles/electrician'), { baseSalaryPaise: 9 })));
  }

  // ---- staff_self: own card only, never written by the apps -------------------------------------------------------------
  for (const [who, id] of [['o1', 'stf_o1'], ['t1', 'stf_t1'], ['d1', 'stf_d1'], ['h1', 'stf_h1']]) {
    await check(`${who} reads own card`, assertSucceeds(getDoc(doc(fs(who), `${S}/staff_self/${id}`))));
    await check(`${who} cannot read a colleague's card`, assertFails(getDoc(doc(fs(who), `${S}/staff_self/${id === 'stf_o1' ? 'stf_t1' : 'stf_o1'}`))));
    await check(`${who} cannot write own card`, assertFails(updateDoc(doc(fs(who), `${S}/staff_self/${id}`), { salary: { monthlyPaise: 1 } })));
  }

  // ---- check-in / check-out writes carry earlyOut -----------------------------------------------------------------------
  const office = { staffId: 'stf_o1', teacherId: 'stf_o1', date: DAY, in: '09:12', out: null, status: 'Late', note: '', source: 'app', updatedAt: 'x', updatedBy: 'o1' };
  const o = doc(fs('o1'), `${S}/staff_attendance/${DAY}_stf_o1`);
  await check('office staff checks in late', assertSucceeds(setDoc(o, office)));
  await check('office staff checks out early', assertSucceeds(updateDoc(o, { out: '16:10', earlyOut: true, updatedAt: 'y' })));
  const teacher = { staffId: 'stf_t1', teacherId: 'stf_t1', date: DAY, in: '08:10', out: null, status: 'Present', source: 'app', updatedAt: 'x', updatedBy: 't1' };
  const t = doc(fs('t1'), `${S}/staff_attendance/${DAY}_stf_t1`);
  await check('teacher checks in', assertSucceeds(setDoc(t, teacher)));
  await check('teacher checks out early', assertSucceeds(setDoc(t, { ...teacher, out: '14:00', earlyOut: true }, { merge: true })));
  const crewDay = (crewId, uid, status) => ({ crewId, date: DAY, in: '06:40', out: null, status, updatedAt: 'x', updatedBy: uid });
  const d = doc(fs('d1'), `${S}/tr_crew_attendance/${DAY}_crw_001`);
  await check('driver checks in late', assertSucceeds(setDoc(d, crewDay('crw_001', 'd1', 'Late'))));
  await check('driver checks out early', assertSucceeds(updateDoc(d, { out: '17:00', earlyOut: true })));
  const h = doc(fs('h1'), `${S}/tr_crew_attendance/${DAY}_crw_002`);
  await check('helper checks in', assertSucceeds(setDoc(h, crewDay('crw_002', 'h1', 'Present'))));
  await check('helper checks out early', assertSucceeds(updateDoc(h, { out: '15:00', earlyOut: true })));
  await check('driver still cannot write the helper\'s day', assertFails(setDoc(doc(fs('d1'), `${S}/tr_crew_attendance/${DAY}_crw_002`), { ...crewDay('crw_002', 'd1', 'Present'), earlyOut: true })));

  assert.ok(checks >= 56);
  console.log(`\n${checks} checks passed`);
} finally {
  await env.cleanup();
}
