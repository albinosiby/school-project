// Staff tasks (contract 18): schools/{sid}/stf_tasks. The admin and the assigners (principal, vice principal, office
// administrator, role staff) create and manage tasks; the assignee (role staff or attendant) reads only their own tasks and
// only starts / completes them. Nobody but the admin deletes.
//   EMULATOR_PROJECT=demo-tasks tools/emulator_exec.sh firestore "cd tools/rules_test && node staffTasks.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, query, where, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-tasks',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const AT = '2026-12-03T09:00:00.000Z';
const task = (extra = {}) => ({
  title: 'Fix the tap in the staff room', details: 'Leaking since Monday', location: 'Staff room', priority: 'High',
  dueDate: '2026-12-05', dueTime: '16:30', assigneeStaffId: 'stf_e1', assigneeName: 'Ravi', assigneeDesignation: 'Plumber',
  status: 'Open', createdAt: AT, createdBy: 'a1', createdByName: 'Office', updatedAt: AT, updatedBy: 'a1', ...extra,
});
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/a1': { role: 'admin', schoolId: 'S1' },
      'users/pr': { role: 'staff', schoolId: 'S1', staffId: 'stf_pr', staffRole: 'principal', name: 'Principal' },
      'users/vp': { role: 'staff', schoolId: 'S1', staffId: 'stf_vp', staffRole: 'vice_principal' },
      'users/oa': { role: 'staff', schoolId: 'S1', staffId: 'stf_oa', staffRole: 'office_administrator' },
      'users/ac': { role: 'staff', schoolId: 'S1', staffId: 'stf_ac', staffRole: 'accountant' },
      'users/e1': { role: 'staff', schoolId: 'S1', staffId: 'stf_e1', staffRole: 'general_staff', name: 'Ravi' },
      'users/e2': { role: 'staff', schoolId: 'S1', staffId: 'stf_e2', staffRole: 'general_staff', name: 'Lata' },
      'users/h1': { role: 'attendant', schoolId: 'S1', staffId: 'stf_h1', crewId: 'crw_002', staffRole: 'helper' },
      'users/d1': { role: 'driver', schoolId: 'S1', staffId: 'stf_e1', crewId: 'crw_001' },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf_e1' },
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'] },
      'users/x1': { role: 'staff', schoolId: 'S2', staffId: 'stf_e1', staffRole: 'principal' },
      'users/sp': { role: 'staff', schoolId: 'S3', staffId: 'stf_sp', staffRole: 'principal' },
      'platform_schools/S3': { status: 'suspended' },
      [`${S}/tr_crew/crw_002`]: { name: 'Sunita', role: 'attendant', busId: 'bus_01', authUid: 'h1' },
      [`${S}/stf_tasks/tsk_1_open`]: task(),
      [`${S}/stf_tasks/tsk_2_other`]: task({ assigneeStaffId: 'stf_e2', assigneeName: 'Lata', assigneeDesignation: 'Cleaner' }),
      [`${S}/stf_tasks/tsk_3_prog`]: task({ status: 'In progress', startedAt: AT }),
      [`${S}/stf_tasks/tsk_4_done`]: task({ status: 'Done', doneAt: AT }),
      [`${S}/stf_tasks/tsk_5_cancel`]: task({ status: 'Cancelled', cancelledAt: AT, cancelReason: 'Not needed' }),
      [`${S}/stf_tasks/tsk_6_helper`]: task({ assigneeStaffId: 'stf_h1', assigneeName: 'Sunita', assigneeDesignation: 'Bus Attendant' }),
      [`${S}/stf_tasks/tsk_7_open`]: task(),
      [`${S}/stf_tasks/tsk_8_open`]: task(),
      'schools/S3/stf_tasks/tsk_1_s3': task({ assigneeStaffId: 'stf_sp' }),
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const t = (uid, id, s = S) => doc(fs(uid), `${s}/stf_tasks/${id}`);
  const mine = (uid, staffId) => getDocs(query(collection(fs(uid), `${S}/stf_tasks`), where('assigneeStaffId', '==', staffId)));
  const all = (uid) => getDocs(collection(fs(uid), `${S}/stf_tasks`));
  const stamp = (uid) => ({ updatedAt: '2026-12-03T10:00:00.000Z', updatedBy: uid });

  // ---- reading --------------------------------------------------------------------------------------------------------
  for (const who of ['a1', 'pr', 'vp', 'oa']) await check(`${who} lists every task`, assertSucceeds(all(who)));
  await check('assignee lists own tasks', assertSucceeds(mine('e1', 'stf_e1')));
  await check('assignee reads own task', assertSucceeds(getDoc(t('e1', 'tsk_1_open'))));
  await check('helper lists own tasks', assertSucceeds(mine('h1', 'stf_h1')));
  await check('assignee cannot read a colleague\'s task', assertFails(getDoc(t('e1', 'tsk_2_other'))));
  await check('assignee cannot list a colleague\'s tasks', assertFails(mine('e1', 'stf_e2')));
  await check('assignee cannot list every task', assertFails(all('e1')));
  await check('accountant (not an assigner) cannot list every task', assertFails(all('ac')));
  for (const who of ['d1', 't1', 'p1', 'x1']) await check(`${who} cannot read a task`, assertFails(getDoc(t(who, 'tsk_1_open'))));
  await check('suspended school: the principal reads nothing', assertFails(getDoc(t('sp', 'tsk_1_s3', 'schools/S3'))));

  // ---- creating -------------------------------------------------------------------------------------------------------
  await check('principal creates a task', assertSucceeds(setDoc(t('pr', 'tsk_100_ab'), task({ createdBy: 'pr', updatedBy: 'pr' }))));
  await check('vice principal creates a task', assertSucceeds(setDoc(t('vp', 'tsk_101_ab'), task({ createdBy: 'vp', updatedBy: 'vp', dueTime: '' }))));
  await check('office administrator creates a task without a time', assertSucceeds(setDoc(t('oa', 'tsk_102_ab'),
    (({ dueTime, ...rest }) => { void dueTime; return rest; })(task({ createdBy: 'oa', updatedBy: 'oa' })))));
  await check('admin creates a task', assertSucceeds(setDoc(t('a1', 'tsk_103_ab'), task())));
  await check('admin cannot create a task without a title', assertFails(setDoc(t('a1', 'tsk_104_ab'), task({ title: '' }))));
  await check('accountant cannot create a task', assertFails(setDoc(t('ac', 'tsk_105_ab'), task({ createdBy: 'ac', updatedBy: 'ac' }))));
  await check('assignee cannot create a task', assertFails(setDoc(t('e1', 'tsk_106_ab'), task({ createdBy: 'e1', updatedBy: 'e1' }))));
  await check('helper cannot create a task', assertFails(setDoc(t('h1', 'tsk_107_ab'), task({ createdBy: 'h1', updatedBy: 'h1' }))));
  await check('a task starts Open', assertFails(setDoc(t('pr', 'tsk_108_ab'), task({ createdBy: 'pr', updatedBy: 'pr', status: 'Done', doneAt: AT }))));
  await check('createdBy is the signed-in assigner', assertFails(setDoc(t('pr', 'tsk_109_ab'), task({ createdBy: 'a1', updatedBy: 'pr' }))));
  await check('the id is tsk_{ms}_{rand}', assertFails(setDoc(t('pr', 'job_1'), task({ createdBy: 'pr', updatedBy: 'pr' }))));
  await check('title is at most 120 characters', assertFails(setDoc(t('pr', 'tsk_110_ab'), task({ createdBy: 'pr', updatedBy: 'pr', title: 'x'.repeat(121) }))));
  await check('details are at most 1000 characters', assertFails(setDoc(t('pr', 'tsk_111_ab'), task({ createdBy: 'pr', updatedBy: 'pr', details: 'x'.repeat(1001) }))));
  await check('priority is one of the four', assertFails(setDoc(t('pr', 'tsk_112_ab'), task({ createdBy: 'pr', updatedBy: 'pr', priority: 'Critical' }))));
  await check('due date is YYYY-MM-DD', assertFails(setDoc(t('pr', 'tsk_113_ab'), task({ createdBy: 'pr', updatedBy: 'pr', dueDate: '5 Dec' }))));
  await check('due time is HH:mm', assertFails(setDoc(t('pr', 'tsk_114_ab'), task({ createdBy: 'pr', updatedBy: 'pr', dueTime: '4pm' }))));
  await check('an assignee is required', assertFails(setDoc(t('pr', 'tsk_115_ab'), task({ createdBy: 'pr', updatedBy: 'pr', assigneeStaffId: '' }))));

  // ---- assigners manage ------------------------------------------------------------------------------------------------
  await check('principal edits an open task', assertSucceeds(updateDoc(t('pr', 'tsk_1_open'), { title: 'Fix both taps', priority: 'Urgent', ...stamp('pr') })));
  await check('principal reassigns a task', assertSucceeds(updateDoc(t('pr', 'tsk_7_open'), { assigneeStaffId: 'stf_e2', assigneeName: 'Lata', ...stamp('pr') })));
  await check('office administrator edits an in-progress task', assertSucceeds(updateDoc(t('oa', 'tsk_3_prog'), { location: 'Block B', ...stamp('oa') })));
  await check('cancelling needs a reason', assertFails(updateDoc(t('pr', 'tsk_8_open'), { status: 'Cancelled', cancelledAt: AT, ...stamp('pr') })));
  await check('vice principal cancels with a reason', assertSucceeds(updateDoc(t('vp', 'tsk_8_open'), { status: 'Cancelled', cancelledAt: AT, cancelReason: 'Done by vendor', ...stamp('vp') })));
  await check('a done task cannot be edited by an assigner', assertFails(updateDoc(t('pr', 'tsk_4_done'), { title: 'x', ...stamp('pr') })));
  await check('a cancelled task cannot be reopened by an assigner', assertFails(updateDoc(t('pr', 'tsk_5_cancel'), { status: 'Open', ...stamp('pr') })));
  await check('createdBy never changes', assertFails(updateDoc(t('pr', 'tsk_3_prog'), { createdBy: 'pr', ...stamp('pr') })));
  await check('accountant cannot edit a task', assertFails(updateDoc(t('ac', 'tsk_3_prog'), { title: 'x', ...stamp('ac') })));
  await check('admin reopens a cancelled task', assertSucceeds(updateDoc(t('a1', 'tsk_5_cancel'), { status: 'Open', ...stamp('a1') })));
  await check('admin edits keep the task valid', assertFails(updateDoc(t('a1', 'tsk_5_cancel'), { priority: 'Whenever' })));

  // ---- the assignee ---------------------------------------------------------------------------------------------------
  const e = 'e1';
  await check('assignee cannot edit the title', assertFails(updateDoc(t(e, 'tsk_1_open'), { title: 'Easy job', ...stamp(e) })));
  await check('assignee cannot reassign', assertFails(updateDoc(t(e, 'tsk_1_open'), { assigneeStaffId: 'stf_e2', ...stamp(e) })));
  await check('assignee cannot cancel', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'Cancelled', cancelledAt: AT, cancelReason: 'No', ...stamp(e) })));
  await check('assignee cannot move the due date', assertFails(updateDoc(t(e, 'tsk_1_open'), { dueDate: '2026-12-30', ...stamp(e) })));
  await check('start needs startedAt', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'In progress', ...stamp(e) })));
  await check('updatedBy is the assignee', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'In progress', startedAt: AT, ...stamp('a1') })));
  await check('assignee starts own task', assertSucceeds(updateDoc(t(e, 'tsk_1_open'), { status: 'In progress', startedAt: AT, ...stamp(e) })));
  await check('cannot start it twice', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'In progress', startedAt: '2026-12-04T00:00:00.000Z', ...stamp(e) })));
  await check('cannot go back to Open', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'Open', ...stamp(e) })));
  await check('done note is at most 500 characters', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'Done', doneAt: AT, doneNote: 'x'.repeat(501), ...stamp(e) })));
  await check('done needs doneAt', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'Done', ...stamp(e) })));
  await check('assignee marks own task done with a note', assertSucceeds(updateDoc(t(e, 'tsk_1_open'), { status: 'Done', doneAt: AT, doneNote: 'Washer replaced', ...stamp(e) })));
  await check('a done task stays done', assertFails(updateDoc(t(e, 'tsk_1_open'), { status: 'In progress', startedAt: AT, ...stamp(e) })));
  await check('assignee cannot touch a colleague\'s task', assertFails(updateDoc(t(e, 'tsk_2_other'), { status: 'In progress', startedAt: AT, ...stamp(e) })));
  await check('helper marks own open task done (no start)', assertSucceeds(updateDoc(t('h1', 'tsk_6_helper'), { status: 'Done', doneAt: AT, ...stamp('h1') })));
  await check('a driver with the same staff id cannot update', assertFails(updateDoc(t('d1', 'tsk_3_prog'), { status: 'Done', doneAt: AT, ...stamp('d1') })));
  await check('a teacher with the same staff id cannot update', assertFails(updateDoc(t('t1', 'tsk_3_prog'), { status: 'Done', doneAt: AT, ...stamp('t1') })));

  // ---- deletes --------------------------------------------------------------------------------------------------------
  for (const who of ['e1', 'pr', 'oa']) await check(`${who} cannot delete a task`, assertFails(deleteDoc(t(who, 'tsk_2_other'))));
  await check('admin deletes a task', assertSucceeds(deleteDoc(t('a1', 'tsk_2_other'))));

  assert.ok(checks >= 60);
  console.log(`\n${checks} checks passed`);
} finally {
  await env.cleanup();
}
