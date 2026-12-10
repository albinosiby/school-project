// Saving and publishing exam marks from the dashboard, shared by the marks entry screens.
//   • saveMark writes one student's mark of a paper (exm_marks) in a transaction that re-checks the paper, its mark
//     sheet when it has one, and the exam setup; a changed mark is no longer "verified" and withdraws the division's
//     published subject result.
//   • publishSubject shows a subject's results of a division to families. The server asks for verified marks, so the
//     entered marks are marked verified first: the school does not verify as a separate step.
import { runTransaction } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { schoolDoc, stamp } from "@/features/fees/logic";
import { markFingerprint } from "../../../../functions/examAssessment";
import { examAction } from "./examService";
import { labelToClassId, publishBlocker, studentIdOf, subjectTeacherId, withoutLabel } from "./logic";
import { isSheetOpen, sheetLockedMessage, type Sheet } from "./sheets";
import { evaluate, type Candidate, type Mark, type Paper } from "./types";

export type Teaching = { id: string; classId: string; subject: string; teacherId: string };
export type MarkTarget = {
  paper: Paper; candidate: Candidate;
  /** the division's label ("8-A"), as kept in exm_papers.published */
  cls: string;
  /** the mark as the screen shows it (undefined when the student has none yet) */
  current?: Mark; sheet?: Sheet; teaching: Teaching[];
};

/** Writes one student's mark of a paper. Throws with a message for the user when it cannot be saved. */
export async function saveMark({ paper, candidate: c, cls, current, sheet, teaching }: MarkTarget, patch: Partial<Mark>) {
  // contract 4: studentId + classId for par_results and the teacher app; teacherId = the subject teacher, so the teacher
  // app lists the mark and the rules let that teacher edit it (ownsExisting)
  const studentId = studentIdOf(c), classId = c.classId || labelToClassId(c.cls);
  // with a sheet the mark belongs to the sheet owner and the admin is "entering on behalf" (enteredBy)
  const teacherId = sheet ? sheet.ownerId : (paper.evaluatorIds?.[classId] ?? subjectTeacherId(teaching, paper.subject, classId));
  const markRef = schoolDoc("exm_marks", current?.id ?? paper.id + "__" + c.id);
  const paperRef = schoolDoc("exm_papers", paper.id);
  const sheetRef = sheet ? schoolDoc("exm_sheets", sheet.id) : null;
  await runTransaction(db, async (tx) => {
    const [currentPaper, currentMark, currentSheet] = await Promise.all([tx.get(paperRef), tx.get(markRef), sheetRef ? tx.get(sheetRef) : null]);
    if (!currentPaper.exists()) throw new Error("Paper unavailable");
    const verifying = Object.keys(patch).every((key) => key === "verified");
    if (currentSheet?.exists()) {
      // sheet branch (contract 1, marks write rules): the sheet status replaces the paper-level lock
      if (!verifying && !isSheetOpen(currentSheet.get("status"))) throw new Error(sheetLockedMessage(currentSheet.get("status")));
      if (!verifying && (currentPaper.get("setupPublished") === false || currentPaper.get("scheduleStatus") === "Cancelled")) throw new Error("Marks entry is locked");
    } else if ((currentPaper.get("locked") || (currentPaper.get("lockedClassIds") || []).includes(classId) || currentPaper.get("setupPublished") === false || ["Cancelled", "Postponed"].includes(currentPaper.get("scheduleStatus"))) && !verifying) throw new Error("Marks entry is locked");
    if ((currentPaper.get("setupVersion") ?? 0) !== (paper.setupVersion ?? 0)) throw new Error("Exam configuration changed");
    const audit = stamp();
    const numericChanged = !verifying;
    const previous = currentMark.data();
    const verification = verifying && patch.verified ? { verificationFingerprint: markFingerprint(previous, { ...currentPaper.data(), theory: currentPaper.get("theory"), internal: currentPaper.get("internal") }) } : {};
    if (verifying && ["theory", "internal", "practical", "gradeValue", "status", "medical"].some((field) => JSON.stringify(previous?.[field]) !== JSON.stringify(current?.[field as keyof Mark]))) throw new Error("Marks changed. Review them again before verification.");
    const onBehalf = currentSheet?.exists() && numericChanged ? { teacherId: currentSheet.get("ownerId") || teacherId, enteredBy: auth.currentUser?.uid ?? "" } : {};
    if (currentMark.exists()) tx.update(markRef, { ...patch, ...verification, studentId, classId,
      ...(!previous?.teacherId && teacherId ? { teacherId } : {}), ...(numericChanged ? { verified: false } : {}), ...onBehalf, ...audit });
    else tx.set(markRef, { id: markRef.id, theory: null, internal: null, medical: false, verified: false,
      paperId: paper.id, candId: c.id, studentId, classId, teacherId, ...patch, ...onBehalf, ...audit });
    if (numericChanged && (currentPaper.get("published") ?? []).includes(cls)) tx.update(paperRef, { published: withoutLabel(currentPaper.get("published"), cls), ...audit });
  });
}

/** The mark a student has for a paper. */
export const markOfStudent = (marks: Mark[], paper: Paper, c: Candidate) => marks.find((m) => m.paperId === paper.id && (m.candId === c.id || (!!m.studentId && m.studentId === studentIdOf(c))));

/**
 * Publishes a subject's results of a division to families. Every student needs a usable mark (or to be absent or
 * exempt). Throws with the reason when it cannot be published.
 */
export async function publishSubject(input: { paper: Paper; cls: string; roster: Candidate[]; marks: Mark[]; sheet?: Sheet; teaching: Teaching[] }) {
  const { paper, cls, roster, marks, sheet, teaching } = input;
  if (!roster.length) throw new Error(`${paper.subject}: no student of ${cls} sits this paper.`);
  const evalOf = (c: Candidate) => evaluate(markOfStudent(marks, paper, c), paper.theory, paper.internal, paper);
  const blocker = publishBlocker(roster.map(evalOf));
  if (blocker) throw new Error(`${paper.subject}: ${blocker}`);
  for (const c of roster.filter((x) => ["passed", "failed"].includes(evalOf(x).state)))
    await saveMark({ paper, candidate: c, cls, current: markOfStudent(marks, paper, c), sheet, teaching }, { verified: true });
  await examAction(paper.cycleId, "subjectPublish", { paperId: paper.id, classId: roster[0]!.classId || labelToClassId(cls) });
}
