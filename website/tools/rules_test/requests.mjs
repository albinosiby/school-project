// Rules for the requests decided in the Approvals inbox (DATA_CONTRACT section 20): the last date for marks entry
// with a teacher's unlock, unlock requests, and gate passes of parents and staff.
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, setLogLevel, Timestamp, updateDoc } from "firebase/firestore";
setLogLevel("silent");
const port = Number(process.env.RULES_TEST_PORT || 18081);
const env = await initializeTestEnvironment({ projectId: "demo-requests", firestore: { host: "127.0.0.1", port, rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8") } });
const S = "schools/S1";
const hours = (n) => Timestamp.fromMillis(Date.now() + n * 3600e3);
const paper = { cycleId: "cycle", grade: "11", classIds: ["cls_11A"], subject: "English", theory: 80, internal: 20, locked: false, studentIds: ["stu1"], evaluatorIds: { cls_11A: "t1" } };
const mark = { paperId: "paper", classId: "cls_11A", studentId: "stu1", candId: "cand_stu1", teacherId: "t1", theory: 70 };
const unlock = { staffId: "t1", teacherId: "t1", cycleId: "cycle", paperId: "paper", classId: "cls_11A", classLabel: "11-A", subject: "English", examTitle: "Term 1", reason: "Was on medical leave", status: "Pending", at: "2026-12-12T10:00:00.000Z" };
const pass = { kind: "student", studentId: "stu1", classId: "cls_11A", classLabel: "11-A", parentUid: "p1", name: "Asha", date: "2026-12-14", time: "11:30", reason: "Dentist appointment", pickup: "Father", status: "Pending", at: "2026-12-12T10:00:00.000Z" };
const staffPass = { kind: "staff", staffId: "t1", teacherId: "t1", name: "Ravi", date: "2026-12-14", time: "13:00", returnTime: "14:00", reason: "Bank work", status: "Pending", at: "2026-12-12T10:00:00.000Z" };
let failed = 0, total = 0;
const check = async (name, p) => { total++; try { await p; console.log("  ok  ", name); } catch (e) { failed++; console.log("  FAIL", name, "-", String(e.message ?? e).split("\n")[0]); } };
const admin = (fn) => env.withSecurityRulesDisabled((context) => fn(context.firestore()));
const setPaper = (patch) => admin((db) => setDoc(doc(db, `${S}/exm_papers/paper`), { ...paper, ...patch }));
try {
  await env.clearFirestore();
  await admin(async (db) => {
    const rows = {
      "users/u1": { schoolId: "S1", role: "teacher", staffId: "t1" },
      "users/u2": { schoolId: "S1", role: "teacher", staffId: "t2" },
      "users/p1": { schoolId: "S1", role: "parent", studentIds: ["stu1"], classIds: ["cls_11A"] },
      "users/p2": { schoolId: "S1", role: "parent", studentIds: ["stu2"], classIds: ["cls_11A"] },
      "users/a1": { schoolId: "S1", role: "admin" },
      [`${S}/classes/cls_11A`]: { grade: "11", section: "A" },
      [`${S}/students/stu1`]: { classId: "cls_11A", status: "Active", guardianUids: ["p1"] },
      [`${S}/students/stu2`]: { classId: "cls_11A", status: "Active", guardianUids: ["p2"] },
      [`${S}/exm_papers/paper`]: paper,
    };
    for (const [path, value] of Object.entries(rows)) await setDoc(doc(db, path), value);
  });
  const t1 = env.authenticatedContext("u1").firestore(), t2 = env.authenticatedContext("u2").firestore();
  const p1 = env.authenticatedContext("p1").firestore(), p2 = env.authenticatedContext("p2").firestore();
  const a1 = env.authenticatedContext("a1").firestore();
  const writeMark = (id) => setDoc(doc(t1, `${S}/exm_marks/${id}`), mark);

  console.log("The last date for marks entry");
  await check("marks are written while there is no last date", assertSucceeds(writeMark("m1")));
  await setPaper({ entryClosesAt: hours(2) });
  await check("and before the last date", assertSucceeds(writeMark("m2")));
  await setPaper({ entryClosesAt: hours(-2) });
  await check("after the last date the teacher cannot write marks", assertFails(writeMark("m3")));
  await check("nor change marks already entered", assertFails(updateDoc(doc(t1, `${S}/exm_marks/m1`), { theory: 60 })));
  await setPaper({ entryClosesAt: hours(-2), entryUnlocks: { t2: hours(5) } });
  await check("another teacher's unlock does not open it", assertFails(writeMark("m4")));
  await setPaper({ entryClosesAt: hours(-2), entryUnlocks: { t1: hours(5) } });
  await check("the teacher's own unlock opens it", assertSucceeds(writeMark("m5")));
  await setPaper({ entryClosesAt: hours(-2), entryUnlocks: { t1: hours(-1) } });
  await check("an unlock that has run out does not", assertFails(writeMark("m6")));
  await setPaper({ locked: true, entryUnlocks: { t1: hours(5) } });
  await check("an unlock also opens a paper the office locked", assertSucceeds(writeMark("m7")));
  await setPaper({});

  console.log("Unlock requests");
  const req = (db, id = "ul_1") => doc(db, `${S}/exm_unlock_requests/${id}`);
  await check("a teacher asks for an unlock", assertSucceeds(setDoc(req(t1), unlock)));
  await check("and reads the own request", assertSucceeds(getDoc(req(t1))));
  await check("another teacher cannot read it", assertFails(getDoc(req(t2))));
  await check("not in another teacher's name", assertFails(setDoc(req(t2, "ul_2"), unlock)));
  await check("not already approved", assertFails(setDoc(req(t1, "ul_3"), { ...unlock, status: "Approved" })));
  await check("not with a decision", assertFails(setDoc(req(t1, "ul_3"), { ...unlock, unlockUntil: "2027-01-01T00:00:00.000Z" })));
  await check("a reason is needed", assertFails(setDoc(req(t1, "ul_3"), { ...unlock, reason: "pls" })));
  await check("the teacher cannot approve the own request", assertFails(updateDoc(req(t1), { status: "Approved" })));
  await check("the admin decides it", assertSucceeds(updateDoc(req(a1), { status: "Rejected", decisionNote: "Results are compiled", decidedBy: "a1" })));
  await check("the teacher asks again after a decision", assertSucceeds(setDoc(req(t1), { ...unlock, reason: "The sheet had a totalling error" })));
  await check("and withdraws a pending request", assertSucceeds(deleteDoc(req(t1))));

  console.log("Gate passes");
  const gp = (db, id) => doc(db, `${S}/gate_passes/${id}`);
  await check("a parent asks for a gate pass for the own child", assertSucceeds(setDoc(gp(p1, "g1"), pass)));
  await check("and reads it", assertSucceeds(getDoc(gp(p1, "g1"))));
  await check("another parent cannot read it", assertFails(getDoc(gp(p2, "g1"))));
  await check("not for another family's child", assertFails(setDoc(gp(p2, "g2"), { ...pass, parentUid: "p2" })));
  await check("not already approved", assertFails(setDoc(gp(p1, "g3"), { ...pass, status: "Approved" })));
  await check("not a staff pass", assertFails(setDoc(gp(p1, "g3"), { ...staffPass })));
  await check("the time must be a clock time", assertFails(setDoc(gp(p1, "g3"), { ...pass, time: "noon" })));
  await check("the parent edits it while pending", assertSucceeds(setDoc(gp(p1, "g1"), { ...pass, time: "12:00" })));
  await check("but cannot approve it", assertFails(updateDoc(gp(p1, "g1"), { status: "Approved" })));
  await check("the admin approves it", assertSucceeds(updateDoc(gp(a1, "g1"), { status: "Approved", decidedBy: "a1" })));
  await check("a decided pass cannot be edited", assertFails(setDoc(gp(p1, "g1"), { ...pass, time: "09:00" })));
  await check("nor withdrawn", assertFails(deleteDoc(gp(p1, "g1"))));
  await check("a teacher asks for the own gate pass", assertSucceeds(setDoc(gp(t1, "g4"), staffPass)));
  await check("not for a colleague", assertFails(setDoc(gp(t2, "g5"), staffPass)));
  await check("a colleague cannot read it", assertFails(getDoc(gp(t2, "g4"))));
  await check("and withdraws it while pending", assertSucceeds(deleteDoc(gp(t1, "g4"))));
  console.log(`${total - failed}/${total} request rules passed`);
  if (failed) process.exitCode = 1;
} finally { await env.cleanup(); }
