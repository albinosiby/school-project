// The exams of the year, as the school planned them: each academic hierarchy (a set of grades) lists its sittings
// (Internal exam 1, 2…, Term exam 1…; Settings → Academic Year), dates them in its academic calendar (Settings →
// Academic Calendar) and gives each grade a marking scheme per sitting (Settings → Exams & Assignments). An exam cycle
// (`exm_cycles`) is created FROM a sitting: it remembers `hierarchyId` + `sittingKey`, and starts with the sitting's
// dates, the hierarchy's classes, and each subject's out-of marks, pass marks and qn paper marking scheme.
import type { AcademicClass } from "@/lib/academicStreams";
import { hierarchySittings, isWeeklyOff, spanEnd, type AcademicHierarchy, type DateSpan, type Holiday, type WeeklyOff } from "@/features/settings/academicStructure";
import { examSubject, planExamFor, planId, readPlan, type AssessmentPlan, type ExamSitting } from "./assessmentPlan";
import { assessmentsFromScheme, schemeId, type SubjectScheme } from "./assessmentScheme";
import { classKey, newAssessment, type Assessment, type ExamSetup } from "./examSetup";
import { subjectTeacherId } from "./logic";
import type { Cycle } from "./types";

export type YearExamState = "undated" | "upcoming" | "ongoing" | "over";
/** One planned exam of the year: a hierarchy's sitting, its dates, and the exam cycle created for it (if any). */
export type YearExam = { id: string; h: AcademicHierarchy; sitting: ExamSitting; span: DateSpan | null; cycle?: Cycle; state: YearExamState; daysAway: number | null };

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(iso + "T12:00:00Z");

/** Every planned exam of the year, soonest first (those without dates last, in the order of the year). */
export function yearExams(hierarchies: AcademicHierarchy[], cycles: Cycle[], today: string): YearExam[] {
  const rows = hierarchies.flatMap((h) => hierarchySittings(h).map((sitting): YearExam => {
    const dated = h.calendar?.exams[sitting.key];
    const span = dated?.start ? dated : null;
    const cycle = cycles.find((c) => c.hierarchyId === h.id && c.sittingKey === sitting.key);
    const state: YearExamState = !span ? "undated" : today < span.start ? "upcoming" : today > spanEnd(span) ? "over" : "ongoing";
    return { id: `${h.id}|${sitting.key}`, h, sitting, span, cycle, state, daysAway: span && state === "upcoming" ? Math.round((at(span.start) - at(today)) / DAY) : null };
  }));
  return rows.sort((a, b) => (a.span ? 0 : 1) - (b.span ? 0 : 1) || (a.span?.start ?? "").localeCompare(b.span?.start ?? ""));
}

/** Whether a set of grades is off on a date: its weekly offs (its own, else the school's) or a holiday of the school or its own. */
export function offDayOf(h: Pick<AcademicHierarchy, "weeklyOff" | "calendar">, schoolOff: WeeklyOff, schoolHolidays: Holiday[]) {
  const holidays = [...schoolHolidays, ...(h.calendar?.holidays ?? [])];
  return (iso: string) => isWeeklyOff(iso, h.weeklyOff ?? schoolOff) || holidays.some((x) => x.start && iso >= x.start && iso <= spanEnd(x));
}

/** The working days of a span, in order. */
export function workingDates(span: DateSpan, isOff: (iso: string) => boolean): string[] {
  const days: string[] = [];
  for (let t = at(span.start), end = at(spanEnd(span)); t <= end; t += DAY) {
    const iso = new Date(t).toISOString().slice(0, 10);
    if (!isOff(iso)) days.push(iso);
  }
  return days;
}

/**
 * A first timetable: each class group's papers on successive working days of the exam's dates (one paper a day; when
 * there are more papers than days, the rest share the last day and are left for the school to move).
 */
export function spreadPapers(assessments: Assessment[], span: DateSpan | null, isOff: (iso: string) => boolean): Assessment[] {
  if (!span?.start) return assessments;
  const days = workingDates(span, isOff);
  if (!days.length) return assessments;
  const seen = new Map<string, number>();
  return assessments.map((a) => {
    const n = seen.get(a.groupKey) ?? 0;
    seen.set(a.groupKey, n + 1);
    return { ...a, date: days[Math.min(n, days.length - 1)]! };
  });
}

/**
 * The wizard's starting point for a planned exam: its name and dates, the hierarchy's classes, and for each class group
 * the subjects of its scheme that sit this exam, out of the marks (with the pass marks and marking scheme) of its plan.
 * A grade whose plan says it does not sit the exam is left out.
 */
export function setupFromSitting(base: ExamSetup, source: {
  h: AcademicHierarchy; sitting: ExamSitting; classes: AcademicClass[]; schemes: SubjectScheme[]; plans: Partial<AssessmentPlan>[];
  assignments: { classId: string; subject: string; teacherId: string }[]; isOff?: (iso: string) => boolean;
  /** the school's active subjects, for a grade with no subjects of its own */
  catalog?: string[];
}): ExamSetup {
  const { h, sitting, classes, schemes, plans, assignments } = source;
  const span = h.calendar?.exams[sitting.key]?.start ? h.calendar.exams[sitting.key]! : null;
  const groups = new Map<string, AcademicClass[]>();
  for (const row of classes) if (h.grades.includes(row.grade)) groups.set(classKey(row), [...(groups.get(classKey(row)) ?? []), row]);
  const classIds: string[] = [];
  const assessments: Assessment[] = [];
  for (const [key, rows] of groups) {
    const exam = planExamFor(readPlan(key, plans.find((p) => p.id === planId(key))), sitting);
    if (!exam.included) continue;
    const ids = rows.map((row) => row.id);
    classIds.push(...ids);
    const scheme = schemes.find((s) => s.id === schemeId(key));
    const fromScheme = scheme ? assessmentsFromScheme(scheme, undefined, { key, grade: rows[0]!.grade, classIds: ids }, assignments) : [];
    // the grade's subjects, as Settings → Exams & Assignments lists them: its scheme, then the subjects of its classes;
    // a grade with none sits every subject of the school
    const own = [...new Set(rows.flatMap((row) => (row as AcademicClass & { subjects?: string[] }).subjects ?? []))].filter((x) => x && !fromScheme.some((a) => a.subject === x));
    const names = fromScheme.length || own.length ? own : source.catalog ?? [];
    const rowsOfGroup = [...fromScheme, ...names.map((subject) => ({
      ...newAssessment(crypto.randomUUID(), rows[0]!.grade, ids, subject), groupKey: key,
      evaluatorIds: Object.fromEntries(ids.map((id) => [id, subjectTeacherId(assignments, subject, id)])),
    }))];
    for (const a of rowsOfGroup) {
      if (a.mode === "grade") { assessments.push(a); continue; }
      const sub = examSubject(exam, a.subject);
      if (!sub.included) continue;
      assessments.push({ ...a, theory: sub.maxMarks, practical: 0, internal: 0, passMarks: sub.passMarks, theoryPass: 0, practicalPass: 0, internalPass: 0,
        ...(sub.paper.length ? { pattern: sub.paper } : {}) });
    }
  }
  return {
    ...base,
    title: `${sitting.name} · ${h.name}`,
    examType: /internal|unit|test/i.test(sitting.kindName) ? "Unit Test" : "Term Exam",
    start: span?.start ?? base.start,
    end: span ? spanEnd(span) : base.end,
    classIds,
    assessments: spreadPapers(assessments, span, source.isOff ?? (() => false)),
    hierarchyId: h.id,
    sittingKey: sitting.key,
  };
}
