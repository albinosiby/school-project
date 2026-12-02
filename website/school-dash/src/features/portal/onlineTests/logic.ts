// Pure helpers of the teacher's online tests (`ts_tests`, teacher-private), ported from the teacher app:
//   - modules/lessons/models/online_test_models.dart (OnlineTest, TestQuestion, TestResults: fields and read defaults),
//   - modules/lessons/bloc/online_tests_bloc.dart (save draft / publish, start, end, reuse, delete, the `ts_notices` entry),
//   - modules/lessons/screens/online_tests_screen.dart (tabs, card lines, the paper preview),
//   - modules/lessons/screens/test_edit_screen.dart (the form, its validation and the question sheet).
// Firestore: the app's FirestoreDataStore writes `ts_tests` / `ts_notices` through the generic PrivateAdapter
// (store_adapters.dart): the full row without `id`, plus `ord` (microseconds, newest first) and the stamp
// `teacherId` (= staffId), `updatedAt`, `updatedBy`.
// Delivery and grading (functions/onlineTests.js, DATA_CONTRACT 13.10): a published test is mirrored to the parents
// (par_tests, without the answer key); a child's answer sheet is graded into `ts_test_results/{testId}_{studentId}`
// (teacherId = the test's teacher). Multiple choice and true / false are marked by the server, short answers by the
// teacher (`manual.{questionId}`); ending the test writes the summary of those real results.
import { classIdLabel } from "@/lib/academicStreams";

export type QuestionType = "MCQ" | "Short Answer" | "True / False";
export type Question = { id: string; section: string; type: string; prompt: string; marks: number; options: string[]; correct: number };
export type Results = { submitted: number; avg: number; high: number; low: number };
export type TestStatus = "draft" | "upcoming" | "live" | "completed";
export type OnlineTest = {
  id: string; code: string; title: string; cls: string; subject: string; type: string; status: string; date: string; time: string;
  duration: number; students: number; cutoff: number; proctor: boolean; grace: boolean; notify: boolean; nq: number;
  results: Results | null; questions: Question[]; ord?: number; teacherId?: string;
  /** the class id (`cls_10B`) the server delivers to; older tests only have the label */
  classId?: string;
  /** set when the teacher starts the test: the answer window runs `duration` minutes from here */
  startedAt?: string;
};
/** a `ts_tests` document as read (anything may be missing) */
export type RawTest = { id: string; [k: string]: unknown };

export const TEST_TYPES = ["Unit Test", "Quiz", "Mid-Term", "Diagnostic"];
export const SECTIONS = ["A", "B", "C"] as const;
export const SECTION_NAMES: Record<string, string> = { A: "MCQ", B: "Short", C: "Cases" };
export const QUESTION_TYPES: [QuestionType, string][] = [["MCQ", "Multiple choice"], ["Short Answer", "Short answer"], ["True / False", "True / False"]];

// ---- reading (OnlineTest.fromJson) ------------------------------------------------------------------------------
const int = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : d);
const str = (v: unknown, d = "") => (v === undefined || v === null ? d : String(v));

export function questionOf(j: Record<string, unknown>): Question {
  return {
    id: str(j.id), section: str(j.section, "A"), type: str(j.type, "MCQ"), prompt: str(j.prompt), marks: int(j.marks, 1),
    options: Array.isArray(j.options) ? j.options.map((o) => String(o)) : [], correct: int(j.correct),
  };
}

export function testOf(j: RawTest): OnlineTest {
  const r = j.results && typeof j.results === "object" ? (j.results as Record<string, unknown>) : null;
  return {
    id: str(j.id), code: str(j.code), title: str(j.title), cls: str(j.cls), subject: str(j.subject), type: str(j.type, "Unit Test"),
    status: str(j.status, "draft"), date: str(j.date), time: str(j.time, "09:30"), duration: int(j.duration, 45), students: int(j.students, 40),
    cutoff: int(j.cutoff, 36), proctor: j.proctor === true, grace: j.grace === true, notify: j.notify === true, nq: int(j.nq),
    results: r ? { submitted: int(r.submitted), avg: int(r.avg), high: int(r.high), low: int(r.low) } : null,
    questions: Array.isArray(j.questions) ? j.questions.filter((q) => !!q && typeof q === "object").map((q) => questionOf(q as Record<string, unknown>)) : [],
    ...(typeof j.ord === "number" ? { ord: j.ord } : {}), ...(typeof j.teacherId === "string" ? { teacherId: j.teacherId } : {}),
    ...(typeof j.classId === "string" && j.classId ? { classId: j.classId } : {}), ...(typeof j.startedAt === "string" && j.startedAt ? { startedAt: j.startedAt } : {}),
  };
}

/** the fields the app writes (OnlineTest.toJson) */
export function testJson(t: OnlineTest) {
  return {
    code: t.code, title: t.title, cls: t.cls, subject: t.subject, type: t.type, status: t.status, date: t.date, time: t.time,
    duration: t.duration, students: t.students, cutoff: t.cutoff, proctor: t.proctor, grace: t.grace, notify: t.notify, nq: t.nq,
    results: t.results, questions: t.questions.map((q) => ({ id: q.id, section: q.section, type: q.type, prompt: q.prompt, marks: q.marks, options: q.options, correct: q.correct })),
    ...(t.classId ? { classId: t.classId } : {}),
  };
}

/** the teacher's own tests, newest first (PrivateAdapter: `teacherId` filter, sortByOrd) */
export function ownTests(rows: RawTest[], staffId: string): OnlineTest[] {
  const own = rows.filter((r) => r.teacherId === staffId).map(testOf);
  return own.map((t, i) => [t, i] as const).sort(([a, i], [b, j]) => (b.ord ?? 0) - (a.ord ?? 0) || i - j).map(([t]) => t);
}

export const totalMarks = (qs: Pick<Question, "marks">[]) => qs.reduce((a, q) => a + q.marks, 0);
export const mcqOnly = (qs: Pick<Question, "type">[]) => qs.length > 0 && qs.every((q) => q.type === "MCQ");
export const sectionMarks = (qs: Pick<Question, "marks" | "section">[], sec: string) => totalMarks(qs.filter((q) => q.section === sec));

// ---- dates and times --------------------------------------------------------------------------------------------
const pad = (n: number) => String(n).padStart(2, "0");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };
const hm = (t: string) => { const [h, m] = t.split(":"); return [Number.parseInt(h ?? "", 10) || 0, Number.parseInt(m ?? "", 10) || 0] as const; };
/** "09:30" → "09:30 AM" (date_helper fmtTime: hh:mm a) */
export function fmtTime(t: string) {
  const [h, m] = hm(t);
  return `${pad(h % 12 === 0 ? 12 : h % 12)}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}
/** "09:30" + 45 → "10:15" (date_helper addMins) */
export function addMins(t: string, mins: number) {
  const [h, m] = hm(t);
  const total = (((h * 60 + m + mins) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}
/** "Fri, 27 Nov 2026" */
export function dateLabel(iso: string, year = false) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? "" : `${WD[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ""}`;
}
/** "Tomorrow, 09:30 AM" / "Fri, 27 Nov • 11:00 AM" (testWhen) */
export function testWhen(t: Pick<OnlineTest, "date" | "time">, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(t.date) || !dateLabel(t.date.slice(0, 10))) return fmtTime(t.time);
  if (t.date === addDays(today, 1)) return `Tomorrow, ${fmtTime(t.time)}`;
  if (t.date === today) return `Today, ${fmtTime(t.time)}`;
  return `${dateLabel(t.date.slice(0, 10))} • ${fmtTime(t.time)}`;
}

// ---- the list ---------------------------------------------------------------------------------------------------
export type Tab = "all" | TestStatus;
export const TABS: [Tab, string][] = [["all", "All"], ["live", "Live"], ["upcoming", "Upcoming"], ["draft", "Drafts"], ["completed", "Completed"]];
export const tabCounts = (tests: Pick<OnlineTest, "status">[]) => Object.fromEntries(TABS.map(([id]) => [id, id === "all" ? tests.length : tests.filter((t) => t.status === id).length])) as Record<Tab, number>;
/** the search of the app (title, class, subject) and the status tab */
export function filterTests<T extends Pick<OnlineTest, "status" | "title" | "cls" | "subject">>(tests: T[], tab: Tab, q: string) {
  const needle = q.trim().toLowerCase();
  return tests.filter((t) => (tab === "all" || t.status === tab) && (!needle || `${t.title} ${t.cls} ${t.subject}`.toLowerCase().includes(needle)));
}
/** the status pill of a card */
export function statusPill(t: Pick<OnlineTest, "status" | "date" | "time">, today: string): { label: string; tone: "danger" | "warning" | "success" | "brand" | "neutral" } {
  if (t.status === "live") return { label: "Live now", tone: "danger" };
  if (t.status === "draft") return { label: "Draft", tone: "warning" };
  if (t.status === "completed") return { label: "Completed", tone: "success" };
  return { label: testWhen(t, today), tone: t.date === addDays(today, 1) || t.date === today ? "brand" : "neutral" };
}
/** "12 MCQs • 45 Mins • Timed Quiz" */
export const paperLine = (t: Pick<OnlineTest, "nq" | "questions" | "duration" | "proctor">) =>
  `${t.nq} ${mcqOnly(t.questions) ? "MCQs" : "Questions"} • ${t.duration} Mins • ${t.proctor ? "Timed Quiz" : "Auto-Grading Enabled"}`;
/** the actions a card offers, by status (online_tests_screen.dart _TestCard) */
export function actionsOf(status: string) {
  return { edit: status === "upcoming" || status === "draft", start: status === "upcoming", end: status === "live", reuse: status === "completed", remove: status !== "live" };
}

// ---- the form ---------------------------------------------------------------------------------------------------
export type TestForm = {
  title: string; type: string; cls: string; subject: string; duration: string; cutoff: string; date: string; time: string;
  proctor: boolean; grace: boolean; notify: boolean; questions: Question[];
};
export type TestErrors = Partial<Record<"title" | "cls" | "subject" | "duration" | "cutoff" | "date" | "time" | "questions", string>>;

/** a new test: tomorrow 09:30, 45 minutes, cutoff 18 marks, every switch on (_TestEditViewState defaults) */
export function emptyTestForm(now: Date, cls = "", subject = ""): TestForm {
  return {
    title: "", type: "Unit Test", cls, subject, duration: "45", cutoff: "18", date: addDays(isoOf(now), 1), time: "09:30",
    proctor: true, grace: true, notify: true, questions: [],
  };
}

/** the form filled from a saved test (_load): the cutoff percentage back into marks */
export function formOfTest(t: OnlineTest, now: Date): TestForm {
  const base = emptyTestForm(now);
  const total = totalMarks(t.questions);
  return {
    title: t.title, type: TEST_TYPES.includes(t.type) ? t.type : "Unit Test", cls: t.cls, subject: t.subject, duration: String(t.duration),
    cutoff: String(Math.floor((t.cutoff * (total === 0 ? 50 : total)) / 100)), date: /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : base.date,
    time: /^\d{1,2}:\d{2}$/.test(t.time) ? t.time : base.time, proctor: t.proctor, grace: t.grace, notify: t.notify, questions: [...t.questions],
  };
}

const whole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : null);
/** the cutoff as a percentage of the total (an empty paper counts as 1 mark) */
export const cutoffPercent = (f: Pick<TestForm, "cutoff" | "questions">) => Math.round(((whole(f.cutoff) ?? 0) * 100) / (totalMarks(f.questions) || 1));

/** the app's checks: assigned class + taught subject, title, duration, cutoff, and a question before publishing */
export function validateTest(f: TestForm, ctx: { classes: string[]; subjects: string[]; publish: boolean }): TestErrors {
  const e: TestErrors = {};
  const scope = "Select an assigned class and a subject listed in your teaching profile.";
  if (!ctx.classes.includes(f.cls)) e.cls = scope;
  if (!f.subject || !ctx.subjects.includes(f.subject)) e.subject = scope;
  if (f.title.trim().length < 3) e.title = "Enter a title (min 3 characters)";
  const d = whole(f.duration);
  if (d === null || d < 5 || d > 300) e.duration = "5–300 mins";
  const total = totalMarks(f.questions);
  const c = whole(f.cutoff);
  if (c === null || (total > 0 && c > total)) e.cutoff = `Max ${total}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = "Pick the examination date";
  if (!/^\d{1,2}:\d{2}$/.test(f.time)) e.time = "Pick the start time";
  if (ctx.publish && !f.questions.length) e.questions = "Add at least one question before publishing";
  return e;
}

/** the status a save writes: a draft, else upcoming (a live or completed test keeps its status) */
export const statusOnSave = (publish: boolean, existing?: Pick<OnlineTest, "status">) =>
  !publish ? "draft" : existing?.status === "live" || existing?.status === "completed" ? existing.status : "upcoming";

const subjectCode = (subject: string) => (subject.length > 4 ? subject.slice(0, 4) : subject).toUpperCase();
/** the code of a new test: TEST-MATH10B-05 (count = the teacher's tests so far) */
export const newTestCode = (subject: string, cls: string, count: number) => `TEST-${subjectCode(subject)}${cls.replaceAll("-", "")}-${String(count + 1).padStart(2, "0")}`;
/** the code of a reused copy: TEST-10B-5 */
export const reuseCode = (cls: string, count: number) => `TEST-${cls.replaceAll("-", "")}-${count + 1}`;

/** OnlineTestSaved: the document to write for a new test or an edit, and the `ts_notices` text when parents are notified */
export function savedTest(f: TestForm, ctx: { publish: boolean; existing?: OnlineTest; count: number; students: number; classId?: string }) {
  const status = statusOnSave(ctx.publish, ctx.existing);
  const total = totalMarks(f.questions) || 1;
  const t: OnlineTest = {
    ...(ctx.existing ?? { id: "", code: "", results: null }), id: ctx.existing?.id ?? "",
    code: ctx.existing ? ctx.existing.code : newTestCode(f.subject, f.cls, ctx.count),
    title: f.title.trim(), cls: f.cls, subject: f.subject, type: f.type, status, date: f.date, time: f.time.padStart(5, "0"),
    duration: Number(f.duration.trim()), students: ctx.existing ? ctx.existing.students : ctx.students,
    cutoff: Math.round((Number(f.cutoff.trim()) * 100) / total), proctor: f.proctor, grace: f.grace, notify: f.notify,
    nq: f.questions.length, results: ctx.existing ? ctx.existing.results : null, questions: f.questions,
    ...(ctx.classId ? { classId: ctx.classId } : {}),
  };
  return {
    doc: testJson(t),
    notice: f.notify && ctx.publish ? `Test "${t.title}" scheduled for Class ${t.cls}` : null,
    message: ctx.publish ? (ctx.existing ? "Changes saved" : "Test published") : "Draft saved",
  };
}

/** OnlineTestStarted: live, and the answer window starts now */
export const startPatch = (now = new Date()) => ({ status: "live", startedAt: now.toISOString() });
/** OnlineTestEnded: completed, with the summary of the real results (the server keeps it current while marking) */
export const endPatch = (results: Pick<TestResult, "score" | "total">[]) => ({ status: "completed", results: summaryOf(results) });
/** OnlineTestReused: a draft copy without results */
export const reusedTest = (t: OnlineTest, count: number) => testJson({ ...t, status: "draft", title: `${t.title} (Copy)`, results: null, code: reuseCode(t.cls, count) });

// ---- results (ts_test_results, functions/onlineTests.js) ---------------------------------------------------------
export type TestResult = {
  id: string; testId: string; studentId: string; name: string; roll: number | null; answers: Record<string, number | string>;
  manual: Record<string, number>; marks: Record<string, number>; score: number; total: number; pending: number; percent: number; submittedAt: string;
};
const numMap = (v: unknown) => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([, x]) => typeof x === "number")) as Record<string, number>;
export function resultOf(j: RawTest): TestResult {
  const answers = Object.fromEntries(Object.entries(j.answers && typeof j.answers === "object" ? j.answers : {})
    .filter(([, x]) => typeof x === "number" || typeof x === "string")) as Record<string, number | string>;
  return {
    id: str(j.id), testId: str(j.testId), studentId: str(j.studentId), name: str(j.name), roll: typeof j.roll === "number" ? j.roll : null, answers,
    manual: numMap(j.manual), marks: numMap(j.marks), score: int(j.score), total: int(j.total), pending: int(j.pending), percent: int(j.percent), submittedAt: str(j.submittedAt),
  };
}
/** the results of one test, by roll then name */
export const resultsOfTest = (rows: RawTest[], testId: string, staffId: string) => rows
  .filter((r) => r.testId === testId && r.teacherId === staffId).map(resultOf)
  .sort((a, b) => (a.roll ?? 1e9) - (b.roll ?? 1e9) || a.name.localeCompare(b.name));

export const autoGraded = (q: Pick<Question, "type">) => q.type === "MCQ" || q.type === "True / False";
/** the server's grading (gradeAnswers in functions/onlineTests.js): automatic questions against the key, short answers
 *  from the teacher's marks (capped), unmarked answered short answers pending, blanks 0 */
export function gradeAnswers(qs: Question[], answers: Record<string, number | string>, manual: Record<string, number>) {
  const marks: Record<string, number> = {};
  let score = 0, total = 0, pending = 0;
  for (const q of qs) {
    const m = Math.max(0, q.marks);
    total += m;
    const a = answers[q.id];
    if (autoGraded(q)) marks[q.id] = a !== undefined && a === q.correct ? m : 0;
    else if (a === undefined || String(a).trim() === "") marks[q.id] = 0;
    else if (typeof manual[q.id] === "number") marks[q.id] = Math.min(m, Math.max(0, Math.round(manual[q.id]!)));
    else { pending++; continue; }
    score += marks[q.id]!;
  }
  return { marks, score, total, pending, percent: total ? Math.round((score * 100) / total) : 0 };
}
/** the teacher marks a short answer: the new `manual` map and the recomputed score (the server recomputes too) */
export function markPatch(t: Pick<OnlineTest, "questions">, r: TestResult, questionId: string, marks: number) {
  const manual = { ...r.manual, [questionId]: marks };
  return { manual, ...gradeAnswers(t.questions, r.answers, manual) };
}
/** submissions, average percentage, highest and lowest score (summaryOf in functions/onlineTests.js) */
export function summaryOf(results: Pick<TestResult, "score" | "total">[]): Results {
  if (!results.length) return { submitted: 0, avg: 0, high: 0, low: 0 };
  const scores = results.map((r) => r.score);
  const total = results.reduce((a, r) => a + (r.total || 0), 0);
  return { submitted: results.length, avg: total ? Math.round((scores.reduce((a, b) => a + b, 0) * 100) / total) : 0, high: Math.max(...scores), low: Math.min(...scores) };
}
/** the answer as the teacher reads it: the option text for multiple choice / true-false */
export function answerText(q: Question, a: number | string | undefined) {
  if (a === undefined || String(a).trim() === "") return "No answer";
  if (typeof a === "number") return q.options[a] !== undefined ? `${String.fromCharCode(65 + a)}. ${q.options[a]}` : "No answer";
  return a;
}

// ---- questions (the question sheet) -----------------------------------------------------------------------------
export type QuestionDraft = { type: string; section: string; prompt: string; marks: string; options: string[]; correct: number };
let seq = 0;
export const newQuestionId = () => `q_${(Date.now() * 1000).toString(36)}${seq++}`;

export function questionDraft(type: string, section: string, initial?: Question): QuestionDraft {
  return {
    type: initial?.type ?? type, section: initial?.section ?? section, prompt: initial?.prompt ?? "",
    marks: String(initial?.marks ?? (type === "Short Answer" ? 3 : 1)),
    options: Array.from({ length: 4 }, (_, i) => initial?.options[i] ?? ""), correct: initial?.correct ?? 0,
  };
}

/** the sheet's checks, in the app's order; null when the question can be added */
export function questionError(d: QuestionDraft) {
  const m = whole(d.marks);
  if (!d.prompt.trim()) return "Enter the question prompt";
  if (m === null || m < 1) return "Marks must be at least 1";
  if (d.type === "MCQ" && d.options.filter((o) => o.trim()).length < 2) return "Provide at least two options";
  if (d.type === "MCQ" && !d.options[d.correct]?.trim()) return "The correct key must have text";
  return null;
}

/** the question as the sheet returns it: MCQ keeps its four options, True / False has two fixed ones, short answers none */
export function questionFrom(d: QuestionDraft, id: string): Question {
  const options = d.type === "MCQ" ? d.options.map((o) => o.trim()) : d.type === "True / False" ? ["True", "False"] : [];
  return { id, section: d.section, type: d.type, prompt: d.prompt.trim(), marks: Number(d.marks.trim()), options, correct: d.correct };
}

/** a copy right after the original, with a new id */
export const duplicateAt = (qs: Question[], i: number, id: string) => [...qs.slice(0, i + 1), { ...qs[i]!, id }, ...qs.slice(i + 1)];

// ---- ids --------------------------------------------------------------------------------------------------------
/** the app's `uid('ts_')` (FirestoreDataStore.add with the collection's first three letters) */
export const newTsId = () => `ts__${Date.now().toString(36)}${Math.floor(Math.random() * (1 << 20)).toString(36)}`;
/** the app's `ord`: microseconds, newest first */
export const ordNow = (now = Date.now()) => now * 1000;

/** class labels ("10-B") of the teacher's class ids, and back */
export const labelOf = (classId: string) => classIdLabel(classId);
export const classIdOfLabel = (label: string, classIds: string[]) => classIds.find((id) => classIdLabel(id) === label);

/** the results card figures */
export function resultFigures(t: Pick<OnlineTest, "results" | "students" | "questions" | "cutoff">) {
  if (!t.results) return null;
  const total = totalMarks(t.questions);
  return {
    submitted: t.results.submitted, students: t.students, avg: t.results.avg, high: t.results.high, low: t.results.low, total,
    submittedPct: t.students > 0 ? Math.round((t.results.submitted * 100) / t.students) : 0,
    cutoffMarks: Math.floor((t.cutoff * (total || 0)) / 100), missing: Math.max(0, t.students - t.results.submitted),
  };
}
