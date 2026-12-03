// Replacement crew (contract 14.12): tr_covers/cov_{leaveId} is written by the school admin (and the product owner) only. The
// crew, office staff, teachers, parents and other schools neither read nor write it; the generic admin rules cover it, so no
// rule names the collection. The cover reaches the bus through tr_crew.busId (written by functions), which crew cannot change.
//   EMULATOR_PROJECT=demo-covers tools/emulator_exec.sh firestore "cd tools/rules_test && node busCovers.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-covers',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const cover = (extra = {}) => ({ leaveId: 'lv_td', busId: 'bus_10', bus: 'BUS-10', role: 'driver', absentCrewId: 'crw_td', absentName: 'Test Driver', coverCrewId: 'crw_rv', coverName: 'Ravi',
  coverPrevBusId: 'bus_07', from: '2026-12-04', to: '2026-12-05', status: 'scheduled', createdAt: '2026-12-03T10:00:00.000Z', createdBy: 'a1', updatedAt: '2026-12-03T10:00:00.000Z', updatedBy: 'a1', ...extra });
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/a1': { role: 'admin', schoolId: 'S1' },
      'users/a2': { role: 'admin', schoolId: 'S2' },
      'platform_admins/own1': { email: 'owner@x.test' },
      'users/d1': { role: 'driver', schoolId: 'S1', crewId: 'crw_rv', name: 'Ravi' },
      'users/d2': { role: 'driver', schoolId: 'S1', crewId: 'crw_td', name: 'Test Driver' },
      'users/h1': { role: 'attendant', schoolId: 'S1', staffId: 'stf_h1', crewId: 'crw_002', name: 'Sunita' },
      'users/o1': { role: 'staff', schoolId: 'S1', staffId: 'stf_o1', staffRole: 'office_staff', name: 'Meera' },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf_t1' },
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], busIds: ['bus_10'] },
      [`${S}/tr_crew/crw_rv`]: { name: 'Ravi', role: 'driver', busId: 'bus_10', bus: 'BUS-10', coverFor: 'crw_td', coverUntil: '2026-12-05', status: 'Active', authUid: 'd1' },
      [`${S}/tr_crew/crw_td`]: { name: 'Test Driver', role: 'driver', busId: 'bus_10', status: 'On leave', authUid: 'd2' },
      [`${S}/tr_crew/crw_002`]: { name: 'Sunita', role: 'attendant', busId: 'bus_10', status: 'Active', authUid: 'h1' },
      [`${S}/tr_buses/bus_10`]: { number: 'BUS-10', driverId: 'crw_rv', driver: 'Ravi', attendantId: 'crw_002' },
      [`${S}/staff/stf_t1`]: { name: 'T', role: 'Teacher', status: 'Active' },
      [`${S}/tr_covers/cov_lv_td`]: cover({ status: 'active' }),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const c = (uid, id = 'cov_lv_td') => doc(fs(uid), `${S}/tr_covers/${id}`);

  // ---- admin / owner ----------------------------------------------------------------------------------------------------
  await check('admin reads a cover', assertSucceeds(getDoc(c('a1'))));
  await check('admin lists covers', assertSucceeds(getDocs(collection(fs('a1'), `${S}/tr_covers`))));
  await check('admin creates a cover', assertSucceeds(setDoc(c('a1', 'cov_lv_new'), cover({ leaveId: 'lv_new' }))));
  await check('admin changes the replacement', assertSucceeds(updateDoc(c('a1', 'cov_lv_new'), { coverCrewId: 'crw_sp', coverName: 'Suresh', coverPrevBusId: '', status: 'scheduled' })));
  await check('admin removes the replacement (cancelled)', assertSucceeds(updateDoc(c('a1', 'cov_lv_new'), { status: 'cancelled' })));
  await check('admin deletes a cover', assertSucceeds(deleteDoc(c('a1', 'cov_lv_new'))));
  await check('product owner reads a cover', assertSucceeds(getDoc(c('own1'))));
  await check('product owner writes a cover', assertSucceeds(updateDoc(c('own1'), { updatedBy: 'own1' })));
  await check('admin of another school cannot read', assertFails(getDoc(c('a2'))));
  await check('admin of another school cannot write', assertFails(setDoc(c('a2', 'cov_x'), cover())));

  // ---- crew (the cover, the absent driver, a helper) and everyone else ---------------------------------------------------
  for (const who of ['d1', 'd2', 'h1', 'o1', 't1', 'p1']) {
    await check(`${who} cannot read a cover`, assertFails(getDoc(c(who))));
    await check(`${who} cannot list covers`, assertFails(getDocs(collection(fs(who), `${S}/tr_covers`))));
    await check(`${who} cannot create a cover`, assertFails(setDoc(c(who, `cov_${who}`), cover({ coverCrewId: 'crw_rv' }))));
    await check(`${who} cannot change a cover`, assertFails(updateDoc(c(who), { status: 'cancelled' })));
    await check(`${who} cannot delete a cover`, assertFails(deleteDoc(c(who))));
  }

  // ---- the cover works the bus through tr_crew.busId, which only the office / functions set ------------------------------
  await check('the cover reads the bus they cover', assertSucceeds(getDoc(doc(fs('d1'), `${S}/tr_buses/bus_10`))));
  await check('the cover cannot move themselves to another bus', assertFails(updateDoc(doc(fs('d1'), `${S}/tr_crew/crw_rv`), { busId: 'bus_07' })));
  await check('the cover cannot clear coverFor', assertFails(updateDoc(doc(fs('d1'), `${S}/tr_crew/crw_rv`), { coverFor: '' })));
  await check('the absent driver cannot take the bus back', assertFails(updateDoc(doc(fs('d2'), `${S}/tr_buses/bus_10`), { driverId: 'crw_td' })));

  assert.ok(checks >= 44);
  console.log(`\n${checks} checks passed`);
} finally {
  await env.cleanup();
}
