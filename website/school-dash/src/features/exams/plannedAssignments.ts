// Assignments of the year. Settings → Exams & Assignments gives each grade a number of assignments per subject (a
// term or a year) and the marks each is out of. Those are graded assignments, and they are independent of homework:
// homework (`ops_homework`) is day-to-day work and never counts here.
// Every planned assignment is a slot: "Assignment 2 of 3 · Maths · 8-A · Term 1". A slot becomes real when its marks
// are saved to `exm_assignments/{classId}__{subject}__{periodId}__{number}`:
//   { classId, grade, subject, periodId, periodName, number, maxMarks, title, date, marks: {studentId: marks}, updatedAt }
// `periodId` is the term's id, or "year" when the grade counts its assignments over the year.
import { compareGrades, type AcademicClass } from "@/lib/academicStreams";
import type { AcademicHierarchy } from "@/features/settings/academicStructure";
import { planId, readPlan, subjectAssignments, type AssessmentPlan } from "./assessmentPlan";
import { schemeId, type SubjectScheme } from "./assessmentScheme";
import { classKey, className } from "./examSetup";

export type AssignmentSlot = { id: string; classId: string; classLabel: string; grade: string; subject: string; periodId: string; periodName: string; number: number; of: number; maxMarks: number };
export type AssignmentDoc = { id: string; classId: string; grade?: string; subject: string; periodId: string; periodName?: string; number: number; maxMarks: number; title?: string; date?: string; marks?: Record<string, number>; deleted?: boolean };

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
export const assignmentId = (classId: string, subject: string, periodId: string, number: number) => `${classId}__${slug(subject)}__${periodId}__${number}`;

/** The subjects of a class, as Settings → Exams & Assignments lists them: its grade's scheme, then its own, then the school's. */
export function classSubjects(row: AcademicClass, schemes: SubjectScheme[], catalog: string[]) {
  const scheme = schemes.find((s) => s.id === schemeId(classKey(row)));
  const fromScheme = (scheme?.subjects ?? []).map((s) => s.subject).filter(Boolean);
  const own = ((row as AcademicClass & { subjects?: string[] }).subjects ?? []).filter(Boolean);
  const names = [...new Set([...fromScheme, ...own])];
  return (names.length ? names : catalog).slice().sort((a, b) => a.localeCompare(b));
}

/** Every planned assignment of the school's classes, by class, subject, term and number. */
export function assignmentSlots(source: { hierarchies: AcademicHierarchy[]; classes: AcademicClass[]; plans: Partial<AssessmentPlan>[]; schemes: SubjectScheme[]; catalog: string[] }): AssignmentSlot[] {
  const out: AssignmentSlot[] = [];
  const classes = [...source.classes].sort((a, b) => compareGrades(a.grade, b.grade) || className(a).localeCompare(className(b)));
  for (const row of classes) {
    const key = classKey(row);
    const plan = readPlan(key, source.plans.find((p) => p.id === planId(key)));
    if (!plan.assignments.enabled) continue;
    const h = source.hierarchies.find((x) => x.grades.includes(row.grade));
    const periods = plan.assignments.scope === "term" && h?.periods.length ? h.periods.map((p) => ({ id: p.id, name: p.name })) : [{ id: "year", name: "Year" }];
    for (const subject of classSubjects(row, source.schemes, source.catalog)) {
      const rule = subjectAssignments(plan.assignments, subject);
      if (!rule.enabled) continue;
      for (const period of periods)
        for (let n = 1; n <= rule.count; n++)
          out.push({ id: assignmentId(row.id, subject, period.id, n), classId: row.id, classLabel: className(row), grade: row.grade, subject, periodId: period.id, periodName: period.name, number: n, of: rule.count, maxMarks: rule.maxMarks });
    }
  }
  return out;
}

/** What is wrong with the marks typed for a slot ("" = nothing). Empty = not marked; marks are whole numbers. */
export function assignmentMarksError(marks: Record<string, string>, maxMarks: number): string {
  for (const raw of Object.values(marks)) {
    if (raw.trim() === "") continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > maxMarks) return `Marks must be whole numbers from 0 to ${maxMarks}`;
  }
  return "";
}

/** The marks to store: only the students that have one. */
export const cleanAssignmentMarks = (marks: Record<string, string>, studentIds: string[]) =>
  Object.fromEntries(studentIds.filter((id) => (marks[id] ?? "").trim() !== "").map((id) => [id, Number(marks[id])] as const));

/** Class average of a saved assignment in percent (null when nobody is marked). */
export function assignmentAverage(doc: Pick<AssignmentDoc, "marks" | "maxMarks"> | undefined): number | null {
  const values = Object.values(doc?.marks ?? {});
  return values.length && doc!.maxMarks > 0 ? Math.round((values.reduce((a, b) => a + b, 0) / values.length / doc!.maxMarks) * 100) : null;
}
