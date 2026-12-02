// Live bus location (tr_live/{busId}, contract 14.10): the crew of a bus share its GPS only while their trip is active and
// switch it off (active false) when the trip ends; guardians read it only for their children's buses (users.busIds).
//   EMULATOR_PROJECT=demo-live-bus tools/emulator_exec.sh firestore "cd tools/rules_test && node liveBus.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-live-bus',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const DAY = '2026-12-02';
const PICKUP = `${DAY}_bus_01_pickup`, DROP = `${DAY}_bus_01_drop`, OTHER_TRIP = `${DAY}_bus_02_pickup`;
const trip = (busId, kind, status) => ({ busId, bus: busId === 'bus_01' ? 'Bus 14' : 'Bus 7', routeName: 'Route 4B', date: DAY, kind, status, total: 1, boarded: 0, dropped: 0, absent: 0 });
const fix = (extra = {}) => {
  const ms = Date.now();
  return {
    busId: 'bus_01', bus: 'Bus 14', tripId: PICKUP, kind: 'pickup', active: true, lat: 28.5677, lng: 77.2433, heading: 92.5, speed: 8.4, accuracy: 6,
    at: new Date(ms).toISOString(), atMs: ms, crewId: 'crw_001', by: 'Ramesh Kumar', ...extra,
  };
};
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], classIds: ['cls_5B'], grns: ['1201'], busIds: ['bus_01'] },
      'users/p2': { role: 'parent', schoolId: 'S1', studentIds: ['stu2'], classIds: ['cls_6A'], busIds: ['bus_02', 'bus_09'] },
      // linked before busIds existed (the function has not re-synced yet): no live location
      'users/p3': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], classIds: ['cls_5B'] },
      'users/d1': { role: 'driver', schoolId: 'S1', crewId: 'crw_001' },
      'users/s1': { role: 'attendant', schoolId: 'S1', crewId: 'crw_002' },
      'users/d3': { role: 'driver', schoolId: 'S1', crewId: 'crw_003' },
      'users/d4': { role: 'driver', schoolId: 'S1', crewId: 'crw_004' },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf1' },
      'users/a1': { role: 'admin', schoolId: 'S1' },
      'users/x1': { role: 'parent', schoolId: 'S2', studentIds: ['stu9'], busIds: ['bus_01'] },
      [`${S}/students/stu1`]: { name: 'Asha', classId: 'cls_5B', guardianUids: ['p1', 'p3'], busId: 'bus_01' },
      [`${S}/students/stu2`]: { name: 'Ravi', classId: 'cls_6A', guardianUids: ['p2'], busId: 'bus_02' },
      [`${S}/tr_crew/crw_001`]: { name: 'Ramesh Kumar', role: 'driver', busId: 'bus_01', status: 'Active' },
      [`${S}/tr_crew/crw_002`]: { name: 'Suresh Yadav', role: 'attendant', busId: 'bus_01', status: 'Active' },
      [`${S}/tr_crew/crw_003`]: { name: 'Mahesh Singh', role: 'driver', busId: 'bus_02', status: 'Active' },
      [`${S}/tr_crew/crw_004`]: { name: 'Spare Driver', role: 'driver', status: 'Active' },
      [`${S}/tr_buses/bus_01`]: { number: '14', regNo: 'DL-01-AB-4092', routeName: 'Route 4B', driverId: 'crw_001', attendantId: 'crw_002' },
      [`${S}/tr_buses/bus_02`]: { number: '7', regNo: 'DL-01-CD-1234', routeName: 'Route 2A', driverId: 'crw_003' },
      [`${S}/tr_trips/${PICKUP}`]: trip('bus_01', 'pickup', 'active'),
      [`${S}/tr_trips/${DROP}`]: trip('bus_01', 'drop', 'scheduled'),
      [`${S}/tr_trips/${OTHER_TRIP}`]: trip('bus_02', 'pickup', 'active'),
      [`${S}/tr_live/bus_02`]: fix({ busId: 'bus_02', bus: 'Bus 7', tripId: OTHER_TRIP, crewId: 'crw_003', by: 'Mahesh Singh' }),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const live = (uid, bus = 'bus_01') => doc(fs(uid), `${S}/tr_live/${bus}`);

  // ---- crew: share while the trip is active ------------------------------------------------------------------------
  await check('a scheduled (not started) trip cannot share a position', assertFails(setDoc(live('d1'), fix({ tripId: DROP, kind: 'drop' }))));
  await check('a trip that does not exist cannot share a position', assertFails(setDoc(live('d1'), fix({ tripId: `2026-12-01_bus_01_pickup` }))));
  await check('another bus\'s active trip cannot be named', assertFails(setDoc(live('d1'), fix({ tripId: OTHER_TRIP }))));
  await check('driver shares the position while the pickup trip is active', assertSucceeds(setDoc(live('d1'), fix())));
  await check('attendant of the same bus updates it', assertSucceeds(setDoc(live('s1'), fix({ crewId: 'crw_002', by: 'Suresh Yadav', lat: 28.5681 }), { merge: true })));
  await check('heading, speed and accuracy are optional', assertSucceeds(setDoc(live('d1'), (({ heading, speed, accuracy, ...rest }) => rest)(fix()))));
  await check('a crew member cannot write as the partner', assertFails(setDoc(live('d1'), fix({ crewId: 'crw_002' }))));
  await check('a crew member cannot write another bus\'s doc', assertFails(setDoc(live('d1', 'bus_02'), fix({ busId: 'bus_02', tripId: OTHER_TRIP }))));
  await check('busId must match the doc id', assertFails(setDoc(live('d1'), fix({ busId: 'bus_02' }))));
  await check('the other bus\'s driver cannot write this bus', assertFails(setDoc(live('d3'), fix({ crewId: 'crw_003' }))));
  await check('crew without a bus cannot share', assertFails(setDoc(live('d4'), fix({ crewId: 'crw_004' }))));
  await check('an unknown field is refused', assertFails(setDoc(live('d1'), fix({ studentIds: ['stu1'] }))));
  await check('a latitude out of range is refused', assertFails(setDoc(live('d1'), fix({ lat: 91 }))));
  await check('a text longitude is refused', assertFails(setDoc(live('d1'), fix({ lng: '77.2' }))));
  await check('a position without coordinates is refused while active', assertFails(setDoc(live('d1'), (({ lat, lng, ...rest }) => rest)(fix()))));
  await check('a text speed is refused', assertFails(setDoc(live('d1'), fix({ speed: 'fast' }))));
  await check('a time far in the future is refused', assertFails(setDoc(live('d1'), fix({ atMs: Date.now() + 3600e3 }))));
  await check('active must be a boolean', assertFails(setDoc(live('d1'), fix({ active: 'yes' }))));
  await check('an unknown direction is refused', assertFails(setDoc(live('d1'), fix({ kind: 'trip' }))));

  // ---- reads ---------------------------------------------------------------------------------------------------------
  await check('guardian reads the live location of the child\'s bus', assertSucceeds(getDoc(live('p1'))));
  await check('guardian cannot read another bus', assertFails(getDoc(live('p1', 'bus_02'))));
  await check('guardian reads by id before the crew first shares it', assertSucceeds(getDoc(live('p2', 'bus_09'))));
  await check('a guardian whose busIds are not synced yet cannot read it', assertFails(getDoc(live('p3'))));
  await check('a parent of another school cannot read it', assertFails(getDoc(live('x1'))));
  await check('guardians cannot list every bus', assertFails(getDocs(collection(fs('p1'), `${S}/tr_live`))));
  await check('guardians cannot write the location', assertFails(setDoc(live('p1'), fix())));
  await check('crew read their own bus\'s live doc', assertSucceeds(getDoc(live('s1'))));
  await check('crew cannot read another bus\'s live doc', assertFails(getDoc(live('d1', 'bus_02'))));
  await check('teachers cannot read it', assertFails(getDoc(live('t1'))));
  await check('teachers cannot write it', assertFails(setDoc(live('t1'), fix())));
  await check('admin reads it', assertSucceeds(getDoc(live('a1'))));

  // ---- trip ends ---------------------------------------------------------------------------------------------------
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `${S}/tr_trips/${PICKUP}`), { status: 'completed' }));
  const off = () => { const ms = Date.now(); return { active: false, at: new Date(ms).toISOString(), atMs: ms, crewId: 'crw_001', by: 'Ramesh Kumar' }; };
  await check('no new position once the trip has ended', assertFails(setDoc(live('d1'), fix({ lat: 28.6 }), { merge: true })));
  await check('driver switches the live location off when the trip ends', assertSucceeds(updateDoc(live('d1'), off())));
  await check('switching off cannot move the doc to another bus', assertFails(updateDoc(live('d1'), { ...off(), busId: 'bus_02' })));
  await check('guardian still reads the inactive doc', assertSucceeds(getDoc(live('p1'))));
  await check('crew cannot delete it', assertFails(deleteDoc(live('d1'))));
  await check('admin can delete it', assertSucceeds(deleteDoc(live('a1'))));

  assert.ok(checks >= 35);
  console.log(`\n${checks} checks passed`);
} finally {
  await env.cleanup();
}
