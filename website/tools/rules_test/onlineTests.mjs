// Online tests from the parent app (DATA_CONTRACT 13.10): par_tests (read-only copies) and par_test_submissions
// (one answer sheet per child, while the test is live and its window open).
//   EMULATOR_PROJECT=demo-online-tests tools/emulator_exec.sh firestore "cd tools/rules_test && node onlineTests.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, getDocs, collection, query, where, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-online-tests',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const now = Date.now();
const copy = (studentId, testId, extra = {}) => ({
  studentId, testId, classId: 'cls_5B', title: 'Fractions quiz', status: 'live', duration: 30, questionIds: ['q1', 'q2', 'q3'],
  questions: [{ id: 'q1', type: 'MCQ', options: ['a', 'b'] }, { id: 'q2', type: 'True / False', options: ['True', 'False'] }, { id: 'q3', type: 'Short Answer', options: [] }],
  opensAtMs: now - 5 * 60e3, endsAtMs: now + 25 * 60e3, closesAtMs: now + 26 * 60e3, ...extra,
});
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], classIds: ['cls_5B'] },
      'users/p2': { role: 'parent', schoolId: 'S1', studentIds: ['stu2'], classIds: ['cls_5B'] },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf1' },
      'platform_schools/S1': { status: 'active' },
      [`${S}/ts_tests/tst1`]: { teacherId: 'stf1', cls: '5-B', status: 'live', questions: [{ id: 'q1', correct: 1 }] },
      [`${S}/par_tests/stu1_tst1`]: copy('stu1', 'tst1'),
      [`${S}/par_tests/stu2_tst1`]: copy('stu2', 'tst1'),
      [`${S}/par_tests/stu1_tst2`]: copy('stu1', 'tst2', { status: 'upcoming', opensAtMs: null, endsAtMs: null, closesAtMs: null }),
      [`${S}/par_tests/stu1_tst3`]: copy('stu1', 'tst3', { status: 'completed' }),
      [`${S}/par_tests/stu1_tst4`]: copy('stu1', 'tst4', { opensAtMs: now - 60 * 60e3, endsAtMs: now - 30 * 60e3, closesAtMs: now - 29 * 60e3 }),
      [`${S}/par_tests/stu1_tst5`]: copy('stu1', 'tst5'),
      [`${S}/ts_test_results/tst1_stu2`]: { teacherId: 'stf1', testId: 'tst1', studentId: 'stu2', score: 1 },
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const sheet = (studentId, testId, extra = {}) => ({
    studentId, testId, uid: 'p1', answers: { q1: 1, q2: 0, q3: 'Half of a whole' }, startedAt: new Date(now - 60e3).toISOString(),
    submittedAt: new Date(now).toISOString(), ...extra,
  });
  const put = (uid, id, data) => setDoc(doc(fs(uid), `${S}/par_test_submissions/${id}`), data);

  await check('guardian reads own child\'s test copy', assertSucceeds(getDoc(doc(fs('p1'), `${S}/par_tests/stu1_tst1`))));
  await check('guardian lists own child\'s tests', assertSucceeds(getDocs(query(collection(fs('p1'), `${S}/par_tests`), where('studentId', '==', 'stu1')))));
  await check('another parent cannot read that copy', assertFails(getDoc(doc(fs('p2'), `${S}/par_tests/stu1_tst1`))));
  await check('parents cannot read the teacher\'s test with the answer key', assertFails(getDoc(doc(fs('p1'), `${S}/ts_tests/tst1`))));
  await check('parents cannot read results', assertFails(getDoc(doc(fs('p2'), `${S}/ts_test_results/tst1_stu2`))));
  await check('parents cannot write the copy', assertFails(updateDoc(doc(fs('p1'), `${S}/par_tests/stu1_tst1`), { status: 'live', closesAtMs: now + 999e6 })));

  await check('blank answer sheet is fine', assertSucceeds(put('p1', 'stu1_tst5', sheet('stu1', 'tst5', { answers: {} }))));
  await check('guardian submits own child\'s answers to a live test', assertSucceeds(put('p1', 'stu1_tst1', sheet('stu1', 'tst1'))));
  await check('guardian reads the submission', assertSucceeds(getDoc(doc(fs('p1'), `${S}/par_test_submissions/stu1_tst1`))));
  await check('only one submission: no replacing', assertFails(put('p1', 'stu1_tst1', sheet('stu1', 'tst1', { answers: { q1: 0 } }))));
  await check('only one submission: no update', assertFails(updateDoc(doc(fs('p1'), `${S}/par_test_submissions/stu1_tst1`), { answers: { q1: 0 } })));
  await check('only one submission: no delete', assertFails(deleteDoc(doc(fs('p1'), `${S}/par_test_submissions/stu1_tst1`))));
  await check('another parent cannot read it', assertFails(getDoc(doc(fs('p2'), `${S}/par_test_submissions/stu1_tst1`))));
  await check('another parent cannot submit for someone else\'s child', assertFails(put('p2', 'stu1_tst1', { ...sheet('stu1', 'tst1'), uid: 'p2' })));
  await check('an upcoming test refuses answers', assertFails(put('p1', 'stu1_tst2', sheet('stu1', 'tst2'))));
  await check('a completed test refuses answers', assertFails(put('p1', 'stu1_tst3', sheet('stu1', 'tst3'))));
  await check('a closed window refuses answers', assertFails(put('p1', 'stu1_tst4', sheet('stu1', 'tst4'))));
  await check('a doc id that does not match the child and test is refused', assertFails(put('p2', 'stu2_tstX', { ...sheet('stu2', 'tst1'), uid: 'p2' })));
  await check('answers to unknown questions are refused', assertFails(put('p2', 'stu2_tst1', { ...sheet('stu2', 'tst1', { answers: { q1: 1, q9: 0 } }), uid: 'p2' })));
  await check('extra fields (e.g. a score) are refused', assertFails(put('p2', 'stu2_tst1', { ...sheet('stu2', 'tst1', { score: 3 }), uid: 'p2' })));
  await check('uid must be the signed-in parent', assertFails(put('p2', 'stu2_tst1', sheet('stu2', 'tst1'))));
  await check('a teacher cannot write answer sheets', assertFails(put('t1', 'stu2_tst1', { ...sheet('stu2', 'tst1'), uid: 't1' })));
  await check('the other child can still submit', assertSucceeds(put('p2', 'stu2_tst1', { ...sheet('stu2', 'tst1'), uid: 'p2' })));
  await check('the teacher reads own results', assertSucceeds(getDoc(doc(fs('t1'), `${S}/ts_test_results/tst1_stu2`))));
  assert.equal(checks, 24);
  console.log(`${checks} online test checks passed`);
} finally {
  await env.cleanup();
}
