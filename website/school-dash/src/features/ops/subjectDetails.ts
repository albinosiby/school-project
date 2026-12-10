// A class's subjects (Classes & Assignments → a class → Subjects): for each subject its teachers, its attendance
// (the submitted period attendance of the lessons the timetable gives the subject), its published exam results and
// its planned assignments with who is still to be marked.
import type { Cycle, Mark as ExamMark, Paper } from "@/features/exams/types";
import { assignmentAverage, type AssignmentDoc, type AssignmentSlot } from "@/features/exams/plannedAssignments";
import { classResults, coversClass, publishedFor, type ClassAttendanceRecord, type ClassStudent, type ClassTeacher } from "./classDetails";
import { periodClass, type Assignment, type ClassRow, type Period } from "./logic";
import { dayOfIso } from "./shared";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part * 1000) / whole) / 10 : null);

/** Every subject the class has: its own list, its teaching assignments, its timetable, its planned assignments and its exam papers. */
export function classSubjectNames(cls: ClassRow, teaching: Assignment[], periods: Period[], slots: AssignmentSlot[], papers: Paper[]) {
  const names = [...(cls.subjects ?? []), ...teaching.filter((a) => a.classId === cls.id).map((a) => a.subject),
    ...periods.filter((p) => periodClass(p) === cls.id).map((p) => p.subject), ...slots.map((s) => s.subject), ...papers.filter((p) => coversClass(p, cls)).map((p) => p.subject)];
  const seen = new Map<string, string>();
  for (const name of names) { const n = String(name ?? "").trim(); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** The teachers of a subject in the class: its teaching assignments first, then whoever the timetable names. */
export function subjectTeachers(cls: ClassRow, subject: string, teaching: Assignment[], periods: Period[], staff: ClassTeacher[]) {
  const out = new Map<string, { id: string; name: string }>();
  for (const a of teaching) if (a.classId === cls.id && same(a.subject, subject) && a.teacherId) out.set(a.teacherId, { id: a.teacherId, name: staff.find((s) => s.id === a.teacherId)?.name ?? "Teacher" });
  for (const p of periods) {
    if (periodClass(p) !== cls.id || !same(p.subject, subject)) continue;
    if (p.teacherId) { if (!out.has(p.teacherId)) out.set(p.teacherId, { id: p.teacherId, name: staff.find((s) => s.id === p.teacherId)?.name ?? p.teacher ?? "Teacher" }); }
    else if (p.teacher && ![...out.values()].some((t) => t.name === p.teacher)) out.set(`name:${p.teacher}`, { id: "", name: p.teacher });
  }
  return [...out.values()];
}

/**
 * Attendance of a subject: the submitted period attendance of the lessons the weekly timetable gives it. A student
 * listed "A" or "E" missed the lesson; everyone else on the record attended (late counts as attended).
 */
export function subjectAttendance(cls: ClassRow, subject: string, periods: Period[], records: ClassAttendanceRecord[], roster: ClassStudent[]) {
  const lessons = new Set(periods.filter((p) => periodClass(p) === cls.id && same(p.subject, subject)).map((p) => `${p.day}#${p.period}`));
  const own = records.filter((r) => !r.deleted && r.submitted !== false && r.classId === cls.id && lessons.has(`${dayOfIso(r.date)}#${r.period}`));
  const missed = new Map<string, number>();
  let attended = 0, total = 0;
  for (const r of own) {
    for (const s of roster) {
      const mark = r.marks?.[s.id];
      total++;
      if (mark === "A" || mark === "E") missed.set(s.id, (missed.get(s.id) ?? 0) + 1); else attended++;
    }
  }
  return { lessons: own.length, perWeek: lessons.size, percentage: pct(attended, total),
    of: (studentId: string) => (own.length ? pct(own.length - (missed.get(studentId) ?? 0), own.length) : null) };
}

export type SubjectExam = { id: string; title: string; date: string; published: boolean; average: number | null; passed: number; failed: number; pending: number; rows: ReturnType<typeof classResults>["rows"] };

/** The subject's paper in every exam the class sits (not drafts), newest first; marks count once the result is published. */
export function subjectExams(cls: ClassRow, roster: ClassStudent[], subject: string, cycles: Cycle[], papers: Paper[], marks: ExamMark[]): SubjectExam[] {
  const own = papers.filter((p) => coversClass(p, cls) && same(p.subject, subject));
  return cycles.filter((c) => c.status !== "Draft" && own.some((p) => p.cycleId === c.id)).map((cycle) => {
    const mine = own.filter((p) => p.cycleId === cycle.id);
    const result = classResults(cls, roster, cycle, mine, marks);
    const scored = result.rows.filter((r) => r.percentage != null);
    return { id: cycle.id, title: cycle.title || cycle.short || "Exam", date: mine.map((p) => p.date).filter(Boolean).sort()[0] ?? "", published: mine.every((p) => publishedFor(p, cls)),
      average: scored.length ? Math.round(scored.reduce((sum, r) => sum + r.percentage!, 0) * 10 / scored.length) / 10 : null, passed: result.passed, failed: result.failed, pending: result.pending, rows: result.rows };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export type SubjectAssignment = { slot: AssignmentSlot; doc?: AssignmentDoc; marked: number; average: number | null; remaining: ClassStudent[]; state: "Marked" | "Partly marked" | "Not marked" };

/** The subject's planned assignments in order, with the students still without marks. */
export function subjectAssignments(subject: string, slots: AssignmentSlot[], docs: Map<string, AssignmentDoc>, roster: ClassStudent[]): SubjectAssignment[] {
  return slots.filter((s) => same(s.subject, subject)).map((slot) => {
    const doc = docs.get(slot.id), marks = doc?.marks ?? {};
    const remaining = roster.filter((s) => marks[s.id] == null), marked = roster.length - remaining.length;
    return { slot, doc, marked, average: assignmentAverage(doc), remaining, state: !marked ? "Not marked" : remaining.length ? "Partly marked" : "Marked" };
  });
}

export type SubjectStudent = { id: string; name: string; roll?: string | number; attendance: number | null; exams: number | null; assignments: number | null; pending: number };

/** Each student's standing in the subject: attendance, published exam marks, assignment marks, and assignments still to be marked. */
export function subjectStudents(roster: ClassStudent[], attendance: ReturnType<typeof subjectAttendance>, exams: SubjectExam[], assignments: SubjectAssignment[]): SubjectStudent[] {
  return roster.map((s) => {
    let got = 0, max = 0, aGot = 0, aMax = 0, pending = 0;
    for (const e of exams) { const r = e.rows.find((x) => x.id === s.id); if (r && r.percentage != null) { got += r.obtained; max += r.maximum; } }
    for (const a of assignments) { const m = a.doc?.marks?.[s.id]; if (m == null) pending++; else { aGot += m; aMax += a.slot.maxMarks; } }
    return { id: s.id, name: s.name, roll: s.roll as string | number | undefined, attendance: attendance.of(s.id), exams: pct(got, max), assignments: pct(aGot, aMax), pending };
  });
}

/** One line of the subject list. */
export function subjectSummary(input: { attendance: ReturnType<typeof subjectAttendance>; exams: SubjectExam[]; assignments: SubjectAssignment[] }) {
  const scored = input.exams.filter((e) => e.average != null);
  const marked = input.assignments.filter((a) => a.average != null);
  return {
    attendance: input.attendance.percentage,
    examAverage: scored.length ? Math.round(scored.reduce((sum, e) => sum + e.average!, 0) * 10 / scored.length) / 10 : null,
    assignmentAverage: marked.length ? Math.round(marked.reduce((sum, a) => sum + a.average!, 0) / marked.length) : null,
    assignmentsDone: input.assignments.filter((a) => a.state === "Marked").length, assignmentsTotal: input.assignments.length,
  };
}
