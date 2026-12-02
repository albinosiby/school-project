// A teacher's own lesson plans (ls_plans): the owner may set the review only to 'none' or 'submitted' (or keep it as it is);
// 'approved' / 'changes' are the reviewer's decision.
//   EMULATOR_PROJECT=demo-plan-review tools/emulator_exec.sh firestore "cd tools/rules_test && node lessonPlanReview.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-plan-review',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const review = (state, by = '') => ({ state, note: by ? 'Looks good' : '', by, at: by ? '2026-11-30T10:00:00Z' : '', submittedAt: '2026-11-29T10:00:00Z' });
const plan = (r, extra = {}) => ({ teacherId: 'stf1', classId: 'cls_5B', subject: 'Maths', chapter: 'Fractions', draft: false, review: r, ...extra });
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [path, data] of Object.entries({
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf1' },
      'platform_schools/S1': { status: 'active' },
      [`${S}/ls_plans/approved1`]: plan(review('approved', 'VP')),
      [`${S}/ls_plans/changes1`]: plan(review('changes', 'VP')),
      [`${S}/ls_plans/sent1`]: plan(review('submitted')),
    })) await setDoc(doc(db, path), data);
  });
  const fs = env.authenticatedContext('t1').firestore();
  const put = (id, data) => setDoc(doc(fs, `${S}/ls_plans/${id}`), data);
  await check('owner creates a plan not sent for review', assertSucceeds(put('new1', plan(review('none')))));
  await check('owner creates a plan sent for review', assertSucceeds(put('new2', plan(review('submitted')))));
  await check('owner cannot create an approved plan', assertFails(put('new3', plan(review('approved', 'stf1')))));
  await check('owner cannot approve a plan waiting for review', assertFails(put('sent1', plan(review('approved', 'stf1')))));
  await check('owner cannot mark own plan as changes asked', assertFails(put('sent1', plan(review('changes', 'stf1')))));
  await check('owner edits a plan keeping the changes-asked review', assertSucceeds(put('changes1', plan(review('changes', 'VP'), { chapter: 'Fractions II' }))));
  await check('owner sends it again', assertSucceeds(put('changes1', plan(review('submitted')))));
  await check('owner edits an approved plan, which clears the review', assertSucceeds(put('approved1', plan(review('none'), { chapter: 'New' }))));
  await check('owner cannot rewrite the reviewer note on an approved plan', assertFails(put('sent1', plan(review('approved', 'Principal')))));
  assert.equal(checks, 9);
  console.log(`${checks} lesson plan review checks passed`);
} finally { await env.cleanup(); }
