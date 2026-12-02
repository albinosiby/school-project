// Behaviour logs and document requests shared with parents (functions/classShare.js): par_behaviour, par_doc_requests,
// par_doc_submissions (Firestore) and the behaviour evidence / document upload folders (Storage).
//   EMULATOR_PROJECT=demo-class-share tools/emulator_exec.sh firestore,storage "cd tools/rules_test && node classShare.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, query, where, updateDoc, deleteDoc, setLogLevel } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';
setLogLevel('silent');
const host = (v, d) => { const [h, p] = (process.env[v] ?? d).split(':'); return { host: h, port: Number(p) }; };
const env = await initializeTestEnvironment({
  projectId: process.env.EMULATOR_PROJECT ?? 'demo-class-share',
  firestore: { ...host('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'), rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  storage: { ...host('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:9199'), rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8') },
});
let checks = 0;
const check = async (name, p) => { await p; checks++; console.log(`ok ${name}`); };
const S = 'schools/S1';
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      'users/p1': { role: 'parent', schoolId: 'S1', studentIds: ['stu1'], classIds: ['cls_5B'] },
      'users/p2': { role: 'parent', schoolId: 'S1', studentIds: ['stu2'], classIds: ['cls_5B'] },
      'users/t1': { role: 'teacher', schoolId: 'S1', staffId: 'stf1' },
      'users/t2': { role: 'teacher', schoolId: 'S1', staffId: 'stf2' },
      'users/t3': { role: 'teacher', schoolId: 'S1', staffId: 'stf3' },
      'users/x1': { role: 'teacher', schoolId: 'S2', staffId: 'stf9' },
      'platform_schools/S1': { status: 'active' },
      [`${S}/classes/cls_5B`]: { grade: '5', section: 'B', classTeacherId: 'stf3' },
      [`${S}/students/stu1`]: { name: 'Aarav', classId: 'cls_5B', guardianUids: ['p1'] },
      [`${S}/students/stu2`]: { name: 'Diya', classId: 'cls_5B', guardianUids: ['p2'] },
      [`${S}/cl_behaviour/bh1`]: { teacherId: 'stf1', studentId: 'stu1', classId: 'cls_5B', kind: 'praise', notify: true },
      [`${S}/cl_behaviour/bh2`]: { teacherId: 'stf1', studentId: 'stu1', classId: 'cls_5B', kind: 'flag', notify: false },
      [`${S}/par_behaviour/bh1`]: { logId: 'bh1', teacherId: 'stf1', studentId: 'stu1', classId: 'cls_5B', kind: 'praise' },
      [`${S}/cl_doc_requests/dr1`]: { teacherId: 'stf1', studentId: 'stu1', doc: 'Birth Certificate', status: 'pending' },
      [`${S}/par_doc_requests/dr1`]: { requestId: 'dr1', teacherId: 'stf1', studentId: 'stu1', classId: 'cls_5B', doc: 'Birth Certificate', status: 'pending' },
      [`${S}/par_doc_requests/dr2`]: { requestId: 'dr2', teacherId: 'stf1', studentId: 'stu1', classId: 'cls_5B', doc: 'Aadhaar', status: 'received' },
      [`${S}/par_doc_requests/dr3`]: { requestId: 'dr3', teacherId: 'stf1', studentId: 'stu2', classId: 'cls_5B', doc: 'TC', status: 'reupload' },
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  const fs = (uid) => env.authenticatedContext(uid).firestore();

  // ---- Firestore: the parents' copies ----
  await check('guardian reads the shared behaviour log of own child', assertSucceeds(getDoc(doc(fs('p1'), `${S}/par_behaviour/bh1`))));
  await check('guardian lists own child\'s behaviour', assertSucceeds(getDocs(query(collection(fs('p1'), `${S}/par_behaviour`), where('studentId', '==', 'stu1')))));
  await check('another parent cannot read it', assertFails(getDoc(doc(fs('p2'), `${S}/par_behaviour/bh1`))));
  await check('another parent cannot list another child\'s behaviour', assertFails(getDocs(query(collection(fs('p2'), `${S}/par_behaviour`), where('studentId', '==', 'stu1')))));
  await check('guardian cannot read the teacher-private log', assertFails(getDoc(doc(fs('p1'), `${S}/cl_behaviour/bh1`))));
  await check('guardian cannot write the parents\' copy', assertFails(updateDoc(doc(fs('p1'), `${S}/par_behaviour/bh1`), { kind: 'note' })));
  await check('a teacher cannot write the parents\' copy', assertFails(setDoc(doc(fs('t1'), `${S}/par_behaviour/bh9`), { teacherId: 'stf1', studentId: 'stu1' })));
  await check('the teacher still owns the private log', assertSucceeds(updateDoc(doc(fs('t1'), `${S}/cl_behaviour/bh2`), { notify: true, teacherId: 'stf1' })));
  await check('another teacher cannot share someone else\'s log', assertFails(updateDoc(doc(fs('t2'), `${S}/cl_behaviour/bh1`), { notify: true })));

  await check('guardian reads own child\'s document request', assertSucceeds(getDoc(doc(fs('p1'), `${S}/par_doc_requests/dr1`))));
  await check('another parent cannot read it', assertFails(getDoc(doc(fs('p2'), `${S}/par_doc_requests/dr1`))));
  await check('guardian cannot read or write the teacher\'s request', assertFails(updateDoc(doc(fs('p1'), `${S}/cl_doc_requests/dr1`), { status: 'submitted' })));
  await check('guardian cannot mark the copy received', assertFails(updateDoc(doc(fs('p1'), `${S}/par_doc_requests/dr1`), { status: 'received' })));

  const up = (studentId, requestId, extra = {}) => ({
    studentId, requestId, uid: 'p1', note: 'Front and back', submittedAt: '2026-11-26T10:00:00Z', updatedAt: '2026-11-26T10:00:00Z',
    files: [{ name: 'a.jpg', url: 'https://x/a.jpg', path: `${S}/doc-requests/${requestId}/1_a.jpg`, type: 'image/jpeg', size: 3 }], ...extra,
  });
  const put = (uid, id, data) => setDoc(doc(fs(uid), `${S}/par_doc_submissions/${id}`), data);
  await check('guardian uploads for an open request', assertSucceeds(put('p1', 'dr1', up('stu1', 'dr1'))));
  await check('guardian replaces the upload', assertSucceeds(put('p1', 'dr1', up('stu1', 'dr1', { note: 'v2' }))));
  await check('guardian reads own upload', assertSucceeds(getDoc(doc(fs('p1'), `${S}/par_doc_submissions/dr1`))));
  await check('another parent cannot read it', assertFails(getDoc(doc(fs('p2'), `${S}/par_doc_submissions/dr1`))));
  await check('a received request refuses uploads', assertFails(put('p1', 'dr2', up('stu1', 'dr2'))));
  await check('another parent cannot upload for someone else\'s child', assertFails(put('p2', 'dr1', { ...up('stu1', 'dr1'), uid: 'p2' })));
  await check('the student must match the request', assertFails(put('p2', 'dr3', { ...up('stu1', 'dr3'), uid: 'p2' })));
  await check('the doc id must be the request id', assertFails(put('p1', 'drX', up('stu1', 'dr1'))));
  await check('no files is refused', assertFails(put('p1', 'dr1', up('stu1', 'dr1', { files: [] }))));
  await check('extra fields (e.g. a status) are refused', assertFails(put('p1', 'dr1', up('stu1', 'dr1', { status: 'received' }))));
  await check('uid must be the signed-in parent', assertFails(put('p1', 'dr1', up('stu1', 'dr1', { uid: 'p2' }))));
  await check('a teacher cannot write uploads', assertFails(put('t1', 'dr1', up('stu1', 'dr1'))));
  await check('a parent cannot delete the upload doc', assertFails(deleteDoc(doc(fs('p1'), `${S}/par_doc_submissions/dr1`))));

  // ---- Storage ----
  const st = (uid) => { const s = env.authenticatedContext(uid).storage(); s.setMaxUploadRetryTime(1500); return s; };
  const upload = (uid, path, mime = 'image/jpeg', bytes = new Uint8Array([1, 2, 3])) => uploadBytes(ref(st(uid), path), bytes, { contentType: mime });
  const ev = `${S}/behaviour/stf1/bh1/1700000000000_cert.pdf`;
  const ev2 = `${S}/behaviour/stf1/bh2/1700000000000_photo.jpg`;
  await check('the teacher uploads evidence into own folder', assertSucceeds(upload('t1', ev, 'application/pdf')));
  await check('the teacher uploads evidence for an unshared log', assertSucceeds(upload('t1', ev2)));
  await check('another teacher cannot upload into that folder', assertFails(upload('t2', `${S}/behaviour/stf1/bh1/1700000000001_x.jpg`)));
  await check('a parent cannot upload evidence', assertFails(upload('p1', `${S}/behaviour/stf1/bh1/1700000000002_x.jpg`)));
  await check('evidence must be PNG, JPG or PDF', assertFails(upload('t1', `${S}/behaviour/stf1/bh1/1700000000003_x.html`, 'text/html')));
  await check('evidence above 10 MB is refused', assertFails(upload('t1', `${S}/behaviour/stf1/bh1/1700000000004_big.jpg`, 'image/jpeg', new Uint8Array(10 * 1024 * 1024 + 1))));
  await check('school staff read evidence', assertSucceeds(getBytes(ref(st('t2'), ev))));
  await check('another school\'s teacher cannot', assertFails(getBytes(ref(st('x1'), ev))));
  await check('the guardian reads evidence of a shared log', assertSucceeds(getBytes(ref(st('p1'), ev))));
  await check('the guardian cannot read evidence of an unshared log', assertFails(getBytes(ref(st('p1'), ev2))));
  await check('another parent cannot read it', assertFails(getBytes(ref(st('p2'), ev))));

  const df = `${S}/doc-requests/dr1/1700000000000_birth.jpg`;
  await check('guardian uploads a photo of the document', assertSucceeds(upload('p1', df)));
  await check('guardian uploads a PDF', assertSucceeds(upload('p1', `${S}/doc-requests/dr1/1700000000001_birth.pdf`, 'application/pdf')));
  await check('other file types are refused', assertFails(upload('p1', `${S}/doc-requests/dr1/1700000000002_x.html`, 'text/html')));
  await check('another parent cannot upload into this request', assertFails(upload('p2', `${S}/doc-requests/dr1/1700000000003_y.jpg`)));
  await check('a received request refuses files', assertFails(upload('p1', `${S}/doc-requests/dr2/1700000000004_y.jpg`)));
  await check('files above 15 MB are refused', assertFails(upload('p1', `${S}/doc-requests/dr1/1700000000005_big.jpg`, 'image/jpeg', new Uint8Array(15 * 1024 * 1024 + 1))));
  await check('a teacher cannot upload into a request folder', assertFails(upload('t1', `${S}/doc-requests/dr1/1700000000006_t.jpg`)));
  await check('the requesting teacher reads the upload', assertSucceeds(getBytes(ref(st('t1'), df))));
  await check('the class teacher reads the upload', assertSucceeds(getBytes(ref(st('t3'), df))));
  await check('another teacher cannot read it', assertFails(getBytes(ref(st('t2'), df))));
  await check('another parent cannot read it', assertFails(getBytes(ref(st('p2'), df))));
  assert.equal(checks, 48);
  console.log(`${checks} class share checks passed`);
} finally {
  await env.cleanup();
}
