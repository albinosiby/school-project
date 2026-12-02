// Admission documents for parents (par_documents + Storage admission-documents, contract 13.13).
//   EMULATOR_PROJECT=demo-par-docs tools/emulator_exec.sh firestore,storage "cd tools/rules_test && node parentDocuments.mjs"
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, setLogLevel } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-par-docs',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  storage: { ...host('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:9199'), rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
const file = (type) => `${S}/admission-documents/stu1/${type}/0a1b2c3d-0000-4000-8000-000000000000`;
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [path, data] of Object.entries({
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], classIds: ['cls_5B'] },
      'users/p2': { role: 'parent', schoolId: 'S1', studentIds: ['stu2'], classIds: ['cls_6A'] },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf1' },
      'platform_schools/S1': { status: 'active' },
      [`${S}/students/stu1`]: { name: 'Asha', classId: 'cls_5B', guardianUids: ['p1'] },
      [`${S}/par_documents/stu1`]: { studentId: 'stu1', docs: [{ type: 'birth', label: 'Birth certificate', name: 'b.pdf', path: file('birth'), status: 'verified' }] },
      [`${S}/adm_documents/stu1`]: { expected: ['birth'], uploads: {} },
    })) await setDoc(doc(db, path), data);
    const st = ctx.storage();
    for (const t of ['birth', 'caste']) await uploadBytes(ref(st, file(t)), new Uint8Array([37, 80, 68, 70, 45]), { contentType: 'application/pdf' });
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();
  const st = (uid) => env.authenticatedContext(uid).storage();
  await check('guardian reads the child\'s documents list', assertSucceeds(getDoc(doc(fs('p1'), `${S}/par_documents/stu1`))));
  await check('another parent cannot read it', assertFails(getDoc(doc(fs('p2'), `${S}/par_documents/stu1`))));
  await check('a teacher cannot read it', assertFails(getDoc(doc(fs('t1'), `${S}/par_documents/stu1`))));
  await check('parents still cannot read adm_documents', assertFails(getDoc(doc(fs('p1'), `${S}/adm_documents/stu1`))));
  await check('parents cannot write par_documents', assertFails(setDoc(doc(fs('p1'), `${S}/par_documents/stu1`), { docs: [] })));
  await check('guardian opens the birth certificate', assertSucceeds(getBytes(ref(st('p1'), file('birth')))));
  await check('guardian cannot open the caste certificate', assertFails(getBytes(ref(st('p1'), file('caste')))));
  await check('another parent cannot open the file', assertFails(getBytes(ref(st('p2'), file('birth')))));
  await check('parents cannot upload admission documents', assertFails(uploadBytes(ref(st('p1'), `${S}/admission-documents/stu1/birth/0a1b2c3d-0000-4000-8000-000000000001`), new Uint8Array([37, 80, 68, 70, 45]), { contentType: 'application/pdf' })));
  console.log(`\n${checks} parent document checks passed`);
} finally {
  await env.cleanup();
}
