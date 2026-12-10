// Settings → Exams & Assignments: one `set_assessment_plans/{planId(groupKey)}` per class group (a grade, or a senior grade
// and stream, keyed like the subject schemes: "9:" / "11:science"). Which exams there are, and how many in each term or
// semester, is set on the Academic Year page (`academicStructure.ts`): the grade's hierarchy lists them. The plan sets,
// for each sitting of those exams (Internal exam 1, 2, 3…, key "internal_exam#1"; see `examSittings`), whether the grade
// sits it, its subjects and their marks and papers, plus the grade's assignments.
// Assignments run each term or once a year.

/** How often assignments run: in every term of the academic year, or once in the year. */
export type PlanScope = "term" | "year";

/**
 * One section of an exam's question paper (the marking scheme), e.g. "Section A": 20 questions of 1 mark;
 * "Section C": 7 questions of 4 marks, answer any 5. `attempt` is how many count (≤ questions).
 */
export type PaperSection = { key: string; name: string; questions: number; marks: number; attempt: number };

/** Marks a question paper is out of: per section, the questions answered × marks each. */
export const paperTotal = (paper: PaperSection[]) => paper.reduce((sum, s) => sum + s.attempt * s.marks, 0);
export const paperQuestions = (paper: PaperSection[]) => paper.reduce((sum, s) => sum + s.questions, 0);

/** One subject of an exam: whether it is examined, what it is out of, its pass marks and its question paper (empty = not set). */
export type ExamSubject = {
  included: boolean; maxMarks: number; passMarks: number; paper: PaperSection[];
  /** attendance % this subject needs for its paper (basis "subject" only); null = the exam's */
  minAttendance?: number | null;
};

/** 33% of the out-of marks, rounded up: the pass marks a subject starts with. */
export const defaultPassMarks = (maxMarks: number) => Math.ceil((Number(maxMarks) || 0) * 0.33);

/**
 * A grade's settings for one exam of its academic pattern, e.g. "Internal exam" (key "internal_exam"): whether it sits
 * it, its subjects and their marks. How many there are in each term comes from the pattern, not from here.
 */
export type PlanExam = {
  /** the sitting's key, "internal_exam#2" (`sittingKey`); plans saved by earlier builds hold one entry per exam ("internal_exam") */
  key: string;
  /** false: the grade does not sit this exam */
  included: boolean;
  /** attendance needed to sit this exam, where it differs from the grade's rule (null = the grade's) */
  minAttendance?: number | null;
  attendanceBasis?: AttendanceBasis | null;
  /** out-of marks a subject starts with */
  maxMarks: number;
  /** by subject name (as in the grade's subject scheme); a subject missing here sits the exam out of `maxMarks` */
  subjects: Record<string, ExamSubject>;
};

/** An exam of the grade's pattern, as the plan needs it: key, name and how many in each term (by term id). */
export type KindRef = { key: string; name: string; short?: string; perPeriod: Record<string, number> };

/** Assignment numbers of one subject; null fields use the grade's assignment defaults. */
export type PlanSubjectAssignments = { enabled: boolean; count: number | null; maxMarks: number | null };

export type PlanAssignments = {
  enabled: boolean;
  scope: PlanScope;
  /** defaults for every subject */
  count: number;
  maxMarks: number;
  /** by subject name (as in the subject scheme); a subject missing here has assignments with the defaults */
  subjects: Record<string, PlanSubjectAssignments>;
};

/**
 * Minimum attendance a student needs to sit exams: off, or a % of their overall attendance ("overall") or of their
 * attendance in the subject ("subject"). Each exam may change the % and basis; with basis "subject" each subject may
 * change the %.
 */
export type AttendanceBasis = "overall" | "subject";
export type ExamAttendance = { enabled: boolean; percent: number; basis: AttendanceBasis };
export const DEFAULT_EXAM_ATTENDANCE: ExamAttendance = { enabled: false, percent: 75, basis: "overall" };

/** `set_assessment_plans/{id}` */
export type AssessmentPlan = {
  id: string;
  groupKey: string;
  grade: string;
  streamId: string;
  exams: PlanExam[];
  assignments: PlanAssignments;
  examAttendance: ExamAttendance;
};

export const planId = (groupKey: string) => "plan_" + groupKey.replace(/:$/, "").replace(":", "_");

let seq = 0;
export const newPlanExamKey = () => `ex${Date.now().toString(36)}${(seq++).toString(36)}`;

const SMALL_EXAM = /internal|unit|periodic|test|class|quiz/i;

type KindLike = Pick<KindRef, "key" | "name">;

/** A grade's starting settings for an exam: small exams (by name) out of 25, the others out of 80. */
export function newPlanExam(kind: KindLike): PlanExam {
  return { key: kind.key, included: true, maxMarks: SMALL_EXAM.test(kind.name) ? 25 : 80, subjects: {} };
}

/**
 * One sitting of an exam: "Internal exam 2" in Term 1. Each sitting is its own plan entry (key "internal_exam#2"), so
 * every sitting has its own subjects, marks and papers. Sittings are numbered through the year.
 */
export type ExamSitting = KindRef & {
  /** the exam's key in the hierarchy */
  kind: string;
  kindName: string;
  /** which sitting of the exam in the year, from 1 */
  n: number;
  /** how many of this exam the year holds */
  ofYear: number;
  termId: string;
  termName: string;
  /** how many of this exam its term holds */
  inTerm: number;
};

export const sittingKey = (kind: string, n: number) => `${kind}#${n}`;
/** The exam key of a sitting key ("internal_exam#2" → "internal_exam"). */
export const kindOfKey = (key: string) => key.split("#")[0]!;

/** Every sitting of the hierarchy's exams, term by term: Term 1's Internal exam 1, 2, 3 and Term exam 1, then Term 2's… */
export function examSittings(kinds: KindRef[], terms: { id: string; name: string }[]): ExamSitting[] {
  const seen = new Map<string, number>();
  return terms.flatMap((term) => kinds.flatMap((kind) => {
    const inTerm = kind.perPeriod[term.id] ?? 0;
    const ofYear = examsInYear(kind);
    return Array.from({ length: inTerm }, () => {
      const n = (seen.get(kind.key) ?? 0) + 1;
      seen.set(kind.key, n);
      const many = ofYear > 1;
      return { key: sittingKey(kind.key, n), name: many ? `${kind.name} ${n}` : kind.name, short: kind.short ? (many ? `${kind.short}${n}` : kind.short) : undefined,
        perPeriod: { [term.id]: 1 }, kind: kind.key, kindName: kind.name, n, ofYear, termId: term.id, termName: term.name, inTerm };
    });
  }));
}

/**
 * The plan's entry for an exam (or a sitting), or a fresh one. A sitting missing from a plan saved per exam (by an
 * earlier build) starts from that exam's entry.
 */
export function planExamFor(plan: Pick<AssessmentPlan, "exams">, kind: KindLike & { kind?: string }): PlanExam {
  const own = plan.exams.find((e) => e.key === kind.key);
  if (own) return own;
  const legacy = kind.kind ? plan.exams.find((e) => e.key === kind.kind) : undefined;
  if (legacy) return { ...copyExam(legacy), key: kind.key };
  return newPlanExam(kind);
}

/** The plan with one entry per exam or sitting, in order (entries no longer held are kept, after). */
export function withKinds(plan: AssessmentPlan, kinds: (KindLike & { kind?: string })[]): AssessmentPlan {
  const listed = kinds.map((k) => planExamFor(plan, k));
  const rest = plan.exams.filter((e) => !kinds.some((k) => k.key === e.key || k.kind === e.key));
  return { ...plan, exams: [...listed, ...rest] };
}

/** A subject's settings in an exam, after defaults. */
export function examSubject(exam: Pick<PlanExam, "maxMarks" | "subjects">, subject: string): ExamSubject {
  const own = exam.subjects[subject];
  if (!own) return { included: true, maxMarks: exam.maxMarks, passMarks: defaultPassMarks(exam.maxMarks), paper: [] };
  return { ...own, passMarks: typeof own.passMarks === "number" ? own.passMarks : defaultPassMarks(own.maxMarks) };
}

/**
 * The exam with a new starting out-of: every subject still on the old starting value follows it (and its pass marks,
 * when they were the default); subjects given their own marks keep them.
 */
export function withStartingMarks(exam: PlanExam, maxMarks: number, subjects: string[]): PlanExam {
  const rows = { ...exam.subjects };
  for (const subject of subjects) {
    const row = examSubject(exam, subject);
    if (!exam.subjects[subject] || row.maxMarks !== exam.maxMarks) continue;
    rows[subject] = { ...row, maxMarks, passMarks: row.passMarks === defaultPassMarks(row.maxMarks) ? defaultPassMarks(maxMarks) : row.passMarks };
  }
  return { ...exam, maxMarks, subjects: rows };
}

/** Out-of marks of the subjects that sit an exam, highest first ("80", or "80 / 40" when they differ). */
export const examMarksText = (exam: PlanExam, subjects: string[]) =>
  [...new Set(examSubjects(exam, subjects).map((s) => examSubject(exam, s).maxMarks))].sort((x, y) => y - x).join(" / ");

/** The subjects that sit an exam. */
export const examSubjects = (exam: PlanExam, subjects: string[]) => subjects.filter((s) => examSubject(exam, s).included);

/** A copy of a question paper with new keys (to reuse it for another subject or exam). */
export const copyPaper = (paper: PaperSection[]) => paper.map((section) => ({ ...section, key: newPlanExamKey() }));
/** A copy of an exam's settings (to copy them to another grade). */
export const copyExam = (exam: PlanExam): PlanExam => ({
  ...exam,
  subjects: Object.fromEntries(Object.entries(exam.subjects).map(([subject, row]) => [subject, { ...row, paper: copyPaper(row.paper) }])),
});

export function newPaperSection(index: number): PaperSection {
  return { key: newPlanExamKey(), name: `Section ${String.fromCharCode(65 + (index % 26))}`, questions: 5, marks: 1, attempt: 5 };
}

export const DEFAULT_ASSIGNMENTS: PlanAssignments = { enabled: false, scope: "term", count: 2, maxMarks: 10, subjects: {} };

export function newPlan(groupKey: string): AssessmentPlan {
  const [grade, streamId = ""] = groupKey.split(":");
  return { id: planId(groupKey), groupKey, grade, streamId, exams: [], assignments: { ...DEFAULT_ASSIGNMENTS, subjects: {} }, examAttendance: { ...DEFAULT_EXAM_ATTENDANCE } };
}

/** How many of an exam the pattern holds in the year. */
export const examsInYear = (kind: Pick<KindRef, "perPeriod">) => Object.values(kind.perPeriod).reduce((a, b) => a + b, 0);

/** Assignments in the year. */
export const yearlyCount = (count: number, scope: PlanScope, terms: number) => (scope === "term" ? count * Math.max(1, terms) : count);

/** Whether the grade sits an exam (an exam the plan has not set yet is sat). */
export const sitsExam = (plan: Pick<AssessmentPlan, "exams">, key: string) => plan.exams.find((e) => e.key === key)?.included !== false;

/** The attendance rule of an exam: the grade's, with the exam's own % and basis where set. */
export function examAttendanceRule(plan: Pick<AssessmentPlan, "examAttendance">, exam: Pick<PlanExam, "minAttendance" | "attendanceBasis">): ExamAttendance {
  const grade = plan.examAttendance;
  return { enabled: grade.enabled, percent: exam.minAttendance ?? grade.percent, basis: exam.attendanceBasis ?? grade.basis };
}

/** Attendance % a subject needs for its paper in an exam (null when the rule is off). */
export function subjectAttendance(plan: Pick<AssessmentPlan, "examAttendance">, exam: PlanExam, subject: string): number | null {
  const rule = examAttendanceRule(plan, exam);
  if (!rule.enabled) return null;
  return rule.basis === "subject" ? exam.subjects[subject]?.minAttendance ?? rule.percent : rule.percent;
}

/** The assignment numbers of a subject after defaults. */
export function subjectAssignments(assignments: PlanAssignments, subject: string) {
  const own = assignments.subjects[subject];
  return {
    enabled: assignments.enabled && (own?.enabled ?? true),
    count: own?.count ?? assignments.count,
    maxMarks: own?.maxMarks ?? assignments.maxMarks,
  };
}

const whole = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const pct = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;

function paperError(paper: PaperSection[], where: string): string {
  const sections = new Set<string>();
  for (const section of paper) {
    const name = section.name.trim();
    if (!name) return `${where}: every qn paper marking scheme section needs a name`;
    const label = `${where}, ${name}`;
    if (sections.has(name.toLowerCase())) return `${label} is listed twice`;
    sections.add(name.toLowerCase());
    if (!whole(section.questions, 1, 200)) return `${label}: the number of questions must be a whole number from 1 to 200`;
    if (!whole(section.marks, 1, 100)) return `${label}: marks per question must be a whole number from 1 to 100`;
    if (!whole(section.attempt, 1, section.questions)) return `${label}: questions to answer must be from 1 to ${section.questions}`;
  }
  return "";
}

/**
 * First problem with a plan draft, or "". `subjects`: the grade's subjects (its subject scheme); `kinds`: the exams of
 * the grade's pattern (only those it sits are checked).
 */
export function planError(plan: AssessmentPlan, subjects: string[] = [], kinds: Pick<KindRef, "key" | "name">[] = []): string {
  const ea = plan.examAttendance;
  if (ea.enabled && !pct(ea.percent)) return "Attendance to sit exams must be a percentage from 0 to 100";
  for (const kind of kinds) {
    const exam = planExamFor(plan, kind);
    if (!exam.included) continue;
    const name = kind.name;
    if (exam.minAttendance != null && !pct(exam.minAttendance)) return `${name}: attendance needed must be a percentage from 0 to 100`;
    if (subjects.length && !examSubjects(exam, subjects).length) return `${name}: include at least one subject`;
    for (const subject of subjects) {
      const row = examSubject(exam, subject);
      if (!row.included) continue;
      const where = `${name}, ${subject}`;
      if (!whole(row.maxMarks, 1, 1000)) return `${where}: out-of marks must be a whole number from 1 to 1000`;
      if (!whole(row.passMarks, 0, row.maxMarks)) return `${where}: pass marks must be a whole number from 0 to ${row.maxMarks}`;
      if (row.minAttendance != null && !pct(row.minAttendance)) return `${where}: attendance needed must be a percentage from 0 to 100`;
      const problem = paperError(row.paper, where);
      if (problem) return problem;
      if (row.paper.length && paperTotal(row.paper) !== row.maxMarks)
        return `${where}: the qn paper marking scheme adds up to ${paperTotal(row.paper)} marks, but the subject is out of ${row.maxMarks}`;
    }
  }
  const a = plan.assignments;
  if (a.enabled) {
    if (!whole(a.count, 1, 50)) return "Assignments: the number per subject must be a whole number from 1 to 50";
    if (!whole(a.maxMarks, 1, 1000)) return "Assignments: marks must be a whole number from 1 to 1000";
    for (const [subject, own] of Object.entries(a.subjects)) {
      if (!own.enabled) continue;
      if (own.count !== null && !whole(own.count, 1, 50)) return `${subject}: the number of assignments must be a whole number from 1 to 50`;
      if (own.maxMarks !== null && !whole(own.maxMarks, 1, 1000)) return `${subject}: assignment marks must be a whole number from 1 to 1000`;
    }
  }
  return "";
}

/**
 * The doc to save: every exam lists each of the grade's subjects explicitly (subjects no longer in the scheme are
 * dropped); assignment overrides only where they differ from the defaults.
 */
export function cleanPlan(plan: AssessmentPlan, subjects: string[] = []): AssessmentPlan {
  const overrides: Record<string, PlanSubjectAssignments> = {};
  for (const [subject, own] of Object.entries(plan.assignments.subjects)) {
    const count = own.count === plan.assignments.count ? null : own.count;
    const maxMarks = own.maxMarks === plan.assignments.maxMarks ? null : own.maxMarks;
    if (!own.enabled || count !== null || maxMarks !== null) overrides[subject] = { enabled: own.enabled, count, maxMarks };
  }
  return {
    ...plan,
    exams: plan.exams.map((exam) => ({ key: exam.key, included: exam.included, maxMarks: exam.maxMarks,
      minAttendance: exam.minAttendance ?? null, attendanceBasis: exam.attendanceBasis ?? null,
      subjects: subjects.length ? Object.fromEntries(subjects.map((subject) => {
        const row = examSubject(exam, subject);
        return [subject, { included: row.included, maxMarks: row.maxMarks, passMarks: row.passMarks, minAttendance: row.minAttendance ?? null, paper: row.paper.map((section) => ({ ...section, name: section.name.trim() })) }];
      })) : exam.subjects })),
    assignments: { ...plan.assignments, subjects: overrides },
  };
}

/** drops the weight older builds stored */
const withoutWeight = <T extends object>(row: T) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== "weight")) as T;

/** Tolerant read of a saved plan (older or hand-edited docs). */
export function readPlan(groupKey: string, doc: Partial<AssessmentPlan> | undefined): AssessmentPlan {
  const base = newPlan(groupKey);
  if (!doc) return base;
  const exams: PlanExam[] = Array.isArray(doc.exams) ? doc.exams.filter((e) => e && typeof e === "object" && e.key).map((e) => ({
    key: String(e.key), included: e.included !== false, maxMarks: Number(e.maxMarks) || 25,
    minAttendance: typeof e.minAttendance === "number" ? e.minAttendance : null,
    attendanceBasis: e.attendanceBasis === "subject" || e.attendanceBasis === "overall" ? e.attendanceBasis : null,
    subjects: e.subjects && typeof e.subjects === "object" ? Object.fromEntries(Object.entries(e.subjects).filter(([, row]) => row && typeof row === "object").map(([subject, row]) => [subject, {
      included: row.included !== false, maxMarks: Number(row.maxMarks) || 0,
      passMarks: typeof row.passMarks === "number" ? row.passMarks : defaultPassMarks(Number(row.maxMarks) || 0),
      minAttendance: typeof row.minAttendance === "number" ? row.minAttendance : null,
      paper: Array.isArray(row.paper) ? row.paper.filter((x) => x && typeof x === "object").map((x) => ({ ...newPaperSection(0), ...x, key: x.key || newPlanExamKey() })) : [],
    }])) : {},
  })) : [];
  const a = doc.assignments && typeof doc.assignments === "object" ? doc.assignments : undefined;
  return {
    ...base,
    exams,
    assignments: a ? { ...DEFAULT_ASSIGNMENTS, ...withoutWeight(a), scope: a.scope === "year" ? "year" : "term", subjects: a.subjects && typeof a.subjects === "object" ? a.subjects : {} } : base.assignments,
    examAttendance: doc.examAttendance && typeof doc.examAttendance === "object"
      ? { enabled: doc.examAttendance.enabled === true, percent: typeof doc.examAttendance.percent === "number" ? doc.examAttendance.percent : DEFAULT_EXAM_ATTENDANCE.percent,
        basis: doc.examAttendance.basis === "subject" ? "subject" : "overall" }
      : base.examAttendance,
  };
}
