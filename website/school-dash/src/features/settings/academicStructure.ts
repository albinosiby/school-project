"use client";
// The academic hierarchy (Settings → Academic Year): how a group of grades runs its year, as
//   hierarchy (e.g. "Secondary classes", for Grades 8–10) → its terms or semesters (the same thing; each hierarchy
//   picks the word; no dates) → the exams in each (e.g. Internal exam ×2, Term exam ×1).
// `set_academic_patterns/{id}`: {name, periodLabel, grades, periods:[{id, name, exams:[{key, name, short, count}]}]}.
// A grade follows at most one hierarchy. Exams & Assignments then sets each grade's subjects and marks for the exams of
// its hierarchy. (Hierarchies saved before periods lived in the doc kept them as `set_terms` with `patternId`; those are
// still read.) The school's dated terms (`set_terms`) for attendance and fees are separate.
// Each hierarchy may carry its academic calendar (`calendar`): the dates of its terms, of each exam sitting (Internal
// exam 1, 2…, see `examSittings`) and its holidays, for the grades of that hierarchy.
import { useMemo } from "react";
import { compareGrades } from "@/lib/academicStreams";
import { examSittings, type ExamSitting } from "@/features/exams/assessmentPlan";
import { useCollection } from "@/lib/useCollection";

/** One exam held in a term: `count` of them (e.g. Internal exam ×2). `key` joins the same exam across terms. */
export type PeriodExam = { key: string; name: string; short: string; count: number };
/** A term (or semester) of a hierarchy, with its exams. */
export type YearPeriod = { id: string; name: string; exams: PeriodExam[] };
export type PeriodLabel = "Term" | "Semester";
/** A date range, YYYY-MM-DD ("" = not set; `end` "" = the same day as `start`). */
export type DateSpan = { start: string; end: string };
export type Holiday = DateSpan & { id: string; name: string };
/** A hierarchy's academic calendar: term dates by term id, exam dates by sitting key ("internal_exam#2"), holidays. */
export type HierarchyCalendar = { periods: Record<string, DateSpan>; exams: Record<string, DateSpan>; holidays: Holiday[] };
/** `set_academic_patterns/{id}` */
export type AcademicHierarchy = { id: string; name: string; periodLabel: PeriodLabel; grades: string[]; periods: YearPeriod[]; calendar?: HierarchyCalendar;
  /** its own weekly offs; null/absent = the school's */
  weeklyOff?: WeeklyOff | null };
/** An exam of a grade's terms, with how many of it each term holds. */
export type ExamKind = { key: string; name: string; short: string; perPeriod: Record<string, number> };
/** `set_config/academic_calendar`: the year's dates, and the holidays of the whole school (every grade). */
export type Calendar = { id: string; start?: string; end?: string; holidays?: unknown; weeklyOff?: unknown };

export const periodLabelOf = (doc?: { periodLabel?: unknown } | null): PeriodLabel => (doc?.periodLabel === "Semester" ? "Semester" : "Term");
/** "Internal exam" → "internal_exam": the same exam in every term, and its key in each grade's exam plan */
export const examKey = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
let seq = 0;
export const newPeriodId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;
export const hierarchyId = (name: string) => "pat_" + (examKey(name) || "hierarchy");

/** The two exams most terms are built from: the internal exams, and the exam at the end of the term. */
export const INTERNAL: PeriodExam = { key: "internal_exam", name: "Internal exam", short: "INT", count: 2 };
export const finalExam = (word: PeriodLabel): PeriodExam => ({ key: examKey(`${word} exam`), name: `${word} exam`, short: word === "Semester" ? "SEM" : "TE", count: 1 });
export const isFinal = (exam: Pick<PeriodExam, "key">) => exam.key === "term_exam" || exam.key === "semester_exam";

/** Ready-made sets of exams for one term. */
export function quickSetups(word: PeriodLabel): { id: string; label: string; exams: PeriodExam[] }[] {
  return [
    { id: "final", label: `Only a ${word.toLowerCase()} exam`, exams: [finalExam(word)] },
    { id: "internals", label: `Internals + ${word.toLowerCase()} exam`, exams: [{ ...INTERNAL }, finalExam(word)] },
  ];
}

/** The exams of some terms in the order they first appear, with their count in each term. */
export function examKinds(periods: Pick<YearPeriod, "id" | "exams">[]): ExamKind[] {
  const kinds = new Map<string, ExamKind>();
  for (const period of periods) for (const exam of period.exams) {
    if (!exam.key || !(exam.count > 0)) continue;
    const kind = kinds.get(exam.key) ?? { key: exam.key, name: exam.name, short: exam.short, perPeriod: {} };
    kind.perPeriod[period.id] = (kind.perPeriod[period.id] ?? 0) + exam.count;
    kinds.set(exam.key, kind);
  }
  return [...kinds.values()];
}
/** "Internal exam ×2, Semester exam" */
export const periodSummary = (exams: PeriodExam[]) => exams.filter((e) => e.count > 0).map((e) => (e.count > 1 ? `${e.name} ×${e.count}` : e.name)).join(", ");

/** Grades as a short list: "Grades LKG – 2" when they run in order through `all`, else "Grades LKG, 2, 5"; "All grades". */
export function gradeList(grades: string[] | undefined, all: string[]) {
  if (!grades?.length) return "No grades";
  const sorted = [...grades].sort(compareGrades);
  const idx = sorted.map((g) => all.indexOf(g));
  const contiguous = idx[0]! >= 0 && idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  if (contiguous && sorted.length === all.length && all.length > 1) return "All grades";
  return contiguous && sorted.length > 2 ? `Grades ${sorted[0]} – ${sorted.at(-1)}` : `Grade${sorted.length > 1 ? "s" : ""} ${sorted.join(", ")}`;
}

const whole = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** First problem with the exams of one term, or "". */
export function periodExamsError(exams: PeriodExam[], where: string): string {
  const names = new Set<string>(), shorts = new Set<string>();
  for (const exam of exams) {
    const name = exam.name.trim();
    if (!name) return `${where}: every exam needs a name`;
    if (names.has(examKey(name))) return `${where}: ${name} is listed twice`;
    names.add(examKey(name));
    const short = exam.short.trim().toUpperCase();
    if (!short || short.length > 8) return `${where}: ${name} needs a short code of up to 8 characters`;
    if (shorts.has(short)) return `${where}: code ${short} is used twice`;
    shorts.add(short);
    if (!whole(exam.count, 0, 20)) return `${where}: the number of ${name} must be a whole number from 0 to 20`;
  }
  return "";
}

/** Trimmed names, upper-case codes, keys from the names, none held 0 times. */
export const cleanPeriodExams = (exams: PeriodExam[]) =>
  exams.filter((e) => e.count > 0).map((e) => ({ key: examKey(e.name), name: e.name.trim(), short: e.short.trim().toUpperCase(), count: e.count }));

/** First problem with a hierarchy draft, or "". `all`: every hierarchy (to keep names and grades apart). */
export function hierarchyError(h: AcademicHierarchy, all: Pick<AcademicHierarchy, "id" | "name" | "grades">[], step: "grades" | "terms" | "exams" | "all" = "all"): string {
  const word = h.periodLabel.toLowerCase();
  if (!h.grades.length) return "Tick the grades that follow this hierarchy";
  for (const grade of h.grades) {
    const other = all.find((d) => d.id !== h.id && d.grades.includes(grade));
    if (other) return `Grade ${grade} already follows ${other.name}`;
  }
  if (step === "grades") return "";
  if (!h.periods.length) return `Add at least one ${word}`;
  const names = new Set<string>();
  for (const p of h.periods) {
    const label = p.name.trim();
    if (!label) return `Every ${word} needs a name`;
    if (names.has(label.toLowerCase())) return `${label} is listed twice`;
    names.add(label.toLowerCase());
  }
  if (step === "terms") return "";
  for (const p of h.periods) {
    const problem = periodExamsError(p.exams, p.name.trim());
    if (problem) return problem;
    if (!p.exams.some((e) => e.count > 0)) return `${p.name.trim()}: add at least one exam`;
  }
  if (step === "exams") return "";
  const name = h.name.trim();
  if (!name) return "Name this hierarchy, e.g. Secondary classes";
  if (all.some((d) => d.id !== h.id && d.name.trim().toLowerCase() === name.toLowerCase())) return `There is already a hierarchy called ${name}`;
  return "";
}

const readExams = (v: unknown): PeriodExam[] => (Array.isArray(v) ? v.filter((e) => e && typeof e === "object").map((e) => ({
  key: String(e.key || examKey(String(e.name ?? ""))), name: String(e.name ?? ""), short: String(e.short ?? ""), count: Number(e.count) || 0,
})) : []);

/** The grades the school has (from its classes), in order. */
export function useSchoolGrades(enabled = true) {
  const classes = useCollection<{ id: string; grade?: string; deleted?: boolean }>("classes", enabled);
  const grades = useMemo(() => [...new Set(classes.rows.filter((c) => c.deleted !== true).map((c) => String(c.grade ?? "").trim()).filter(Boolean))].sort(compareGrades), [classes.rows]);
  return { ready: classes.ready, grades };
}

type HierarchyDoc = { id: string; name: string; periodLabel?: string; grades?: string[]; periods?: unknown; calendar?: unknown; weeklyOff?: unknown; deleted?: boolean };
type OldTerm = { id: string; name: string; start?: string; patternId?: string; exams?: unknown; deleted?: boolean };

/** The academic hierarchies, and the hierarchy (and so the terms and exams) each grade follows. */
export function useYearStructure() {
  const col = useCollection<HierarchyDoc>("set_academic_patterns");
  const oldTerms = useCollection<OldTerm>("set_terms");
  const config = useCollection<Calendar>("set_config");
  const hierarchies: AcademicHierarchy[] = col.rows.filter((h) => !h.deleted).map((h) => ({
    id: h.id, name: h.name, periodLabel: periodLabelOf(h), grades: Array.isArray(h.grades) ? h.grades.map(String) : [],
    periods: Array.isArray(h.periods)
      ? h.periods.filter((p) => p && typeof p === "object").map((p: { id?: string; name?: string; exams?: unknown }, i) => ({ id: String(p.id || `p${i + 1}`), name: String(p.name ?? ""), exams: readExams(p.exams) }))
      : oldTerms.rows.filter((t) => t.patternId === h.id && !t.deleted).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? "")).map((t) => ({ id: t.id, name: t.name, exams: readExams(t.exams) })),
    calendar: readCalendar(h.calendar), weeklyOff: readWeeklyOff(h.weeklyOff),
  })).sort((a, b) => { // in school order: by each one's lowest grade (Kindergarten, Primary … Senior); one with no grades last
    const first = (h: AcademicHierarchy) => [...h.grades].sort(compareGrades)[0];
    const x = first(a), y = first(b);
    return (x === undefined || y === undefined ? Number(x === undefined) - Number(y === undefined) : compareGrades(x, y)) || a.name.localeCompare(b.name);
  });
  const hierarchyOf = (grade: string) => hierarchies.find((h) => h.grades.includes(grade)) ?? null;
  /** the terms of a grade, in order */
  const termsOf = (grade: string) => hierarchyOf(grade)?.periods ?? [];
  const wordOf = (grade: string): PeriodLabel => hierarchyOf(grade)?.periodLabel ?? "Term";
  return { ready: col.ready && oldTerms.ready && config.ready, error: col.error, calendar: config.rows.find((r) => r.id === "academic_calendar"),
    hierarchies, hierarchyOf, termsOf, wordOf, col, config, reload: col.reload };
}

// ── Academic calendar ─────────────────────────────────────────────────────────────────────────────────────────────

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown) => (typeof v === "string" && ISO.test(v) ? v : "");
const readSpan = (v: unknown): DateSpan => (v && typeof v === "object" ? { start: day((v as DateSpan).start), end: day((v as DateSpan).end) } : { start: "", end: "" });
const readSpans = (v: unknown) => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, readSpan(x)])) : {});

export const EMPTY_CALENDAR: HierarchyCalendar = { periods: {}, exams: {}, holidays: [] };

/** Tolerant read of a hierarchy's `calendar`. */
export function readCalendar(v: unknown): HierarchyCalendar {
  if (!v || typeof v !== "object") return { ...EMPTY_CALENDAR, holidays: [] };
  const c = v as { periods?: unknown; exams?: unknown; holidays?: unknown };
  return {
    periods: readSpans(c.periods), exams: readSpans(c.exams),
    holidays: Array.isArray(c.holidays) ? c.holidays.filter((x) => x && typeof x === "object").map((x, i) => ({ id: String(x.id || `h${i + 1}`), name: String(x.name ?? ""), ...readSpan(x) })) : [],
  };
}

/** The last day of a span (its start when it has no end). */
export const spanEnd = (s: DateSpan) => s.end || s.start;
const isSet = (s?: DateSpan) => !!s && (!!s.start || !!s.end);

/** The calendar to save: spans that are not set are dropped, holiday names trimmed. */
export function cleanCalendar(c: HierarchyCalendar): HierarchyCalendar {
  const keep = (r: Record<string, DateSpan>) => Object.fromEntries(Object.entries(r).filter(([, s]) => isSet(s)).map(([k, s]) => [k, { start: s.start, end: s.end && s.end !== s.start ? s.end : "" }]));
  return { periods: keep(c.periods), exams: keep(c.exams), holidays: c.holidays.map((h) => ({ ...h, name: h.name.trim(), end: h.end && h.end !== h.start ? h.end : "" })) };
}

/** The terms or semesters running on `today` by the Academic Calendar's dates, one name each ("Term 2", "Semester 2"). */
export function runningPeriods(hierarchies: Pick<AcademicHierarchy, "periods" | "calendar">[], today: string): string[] {
  const names = hierarchies.flatMap((h) => h.periods.filter((p) => { const s = h.calendar?.periods[p.id]; return !!s?.start && s.start <= today && today <= spanEnd(s); }).map((p) => p.name.trim()));
  return [...new Set(names.filter(Boolean))];
}

/** The exam sittings of a hierarchy, term by term (Internal exam 1, 2…). */
export const hierarchySittings = (h: Pick<AcademicHierarchy, "periods">): ExamSitting[] => examSittings(examKinds(h.periods), h.periods);

/**
 * First problem with a hierarchy's calendar, or "". `year`: the academic year's dates, when set. Terms must have both
 * dates, in order and without overlapping; exams fall inside their term (or the year); holidays need a name and a
 * start, inside the year.
 */
export function calendarError(h: Pick<AcademicHierarchy, "periods" | "periodLabel">, c: HierarchyCalendar, year?: { start?: string; end?: string } | null): string {
  const inYear = (s: DateSpan) => !year?.start || !year.end || (s.start >= year.start && spanEnd(s) <= year.end);
  const yearText = "the academic year";
  let last: { name: string; end: string } | null = null;
  for (const p of h.periods) {
    const s = c.periods[p.id];
    if (!isSet(s)) continue;
    if (!s!.start || !s!.end) return `${p.name}: set both its first and last day`;
    if (s!.end < s!.start) return `${p.name}: the last day is before the first`;
    if (!inYear(s!)) return `${p.name} must fall within ${yearText}`;
    if (last && s!.start <= last.end) return `${p.name} must start after ${last.name} ends`;
    last = { name: p.name, end: s!.end };
  }
  for (const k of hierarchySittings(h)) {
    const s = c.exams[k.key];
    if (!isSet(s)) continue;
    if (!s!.start) return `${k.name}: set its first day`;
    if (spanEnd(s!) < s!.start) return `${k.name}: the last day is before the first`;
    const term = c.periods[k.termId];
    if (term?.start && term.end) { if (s!.start < term.start || spanEnd(s!) > term.end) return `${k.name} must fall within ${k.termName}`; }
    else if (!inYear(s!)) return `${k.name} must fall within ${yearText}`;
  }
  for (const hol of c.holidays) {
    const name = hol.name.trim();
    if (!name) return "Every holiday needs a name";
    if (!hol.start) return `${name}: set its first day`;
    if (spanEnd(hol) < hol.start) return `${name}: the last day is before the first`;
    if (!inYear(hol)) return `${name} must fall within ${yearText}`;
  }
  return "";
}

export type CalendarEntry = DateSpan & { kind: "term" | "exam" | "holiday" | "event" | "meeting" | "live"; label: string; key: string;
  /** whose it is, in the school's combined calendar: a hierarchy's name, or "All grades" */
  tag?: string };

/** Everything dated in a hierarchy's calendar, in date order: terms, exams and holidays. */
export function calendarEntries(h: Pick<AcademicHierarchy, "periods">, c: HierarchyCalendar, tag?: string): CalendarEntry[] {
  const out: CalendarEntry[] = [];
  for (const p of h.periods) { const s = c.periods[p.id]; if (s?.start) out.push({ ...s, kind: "term", label: p.name, key: "t:" + p.id }); }
  for (const k of hierarchySittings(h)) { const s = c.exams[k.key]; if (s?.start) out.push({ ...s, kind: "exam", label: k.name, key: "e:" + k.key }); }
  for (const hol of c.holidays) if (hol.start) out.push({ start: hol.start, end: hol.end, kind: "holiday", label: hol.name || "Holiday", key: "h:" + hol.id });
  const rank = { term: 0, exam: 1, holiday: 2, event: 3, meeting: 4, live: 5 };
  if (tag) for (const e of out) { e.tag = tag; e.key = tag + ":" + e.key; }
  return out.sort((a, b) => a.start.localeCompare(b.start) || rank[a.kind] - rank[b.kind]);
}

/** "Term 1 dated · 4 of 8 exams dated · 3 holidays" */
export function calendarDigest(h: Pick<AcademicHierarchy, "periods" | "periodLabel">, c?: HierarchyCalendar): string {
  if (!c) return "";
  const terms = h.periods.filter((p) => c.periods[p.id]?.start).length;
  const sittings = hierarchySittings(h);
  const exams = sittings.filter((k) => c.exams[k.key]?.start).length;
  if (!terms && !exams && !c.holidays.length) return "";
  const word = h.periodLabel.toLowerCase();
  return [`${terms} of ${h.periods.length} ${word}s dated`, `${exams} of ${sittings.length} exams dated`, `${c.holidays.length} holiday${c.holidays.length === 1 ? "" : "s"}`].join(" · ");
}

const ORDER = { term: 0, exam: 1, holiday: 2, event: 3, meeting: 4, live: 5 };
/** The school's one academic calendar: every hierarchy's terms, exams and holidays, and the whole-school holidays. */
export function schoolCalendarEntries(hierarchies: AcademicHierarchy[], schoolHolidays: Holiday[]): CalendarEntry[] {
  return [
    ...calendarEntries({ periods: [] }, { periods: {}, exams: {}, holidays: schoolHolidays }, "All grades"),
    ...hierarchies.flatMap((h) => (h.calendar ? calendarEntries(h, h.calendar, h.name) : [])),
  ].sort((a, b) => a.start.localeCompare(b.start) || ORDER[a.kind] - ORDER[b.kind] || (a.tag ?? "").localeCompare(b.tag ?? ""));
}

// ── Working days ──────────────────────────────────────────────────────────────────────────────────────────────────
// Which weekdays are off: every week ("all"), or only some weeks of the month (1 = the month's 1st such day … 5).
// The school's are `set_config/academic_calendar.weeklyOff`; a hierarchy may have its own (`weeklyOff`, null = the
// school's). Keys are weekdays as Date#getDay: "0" Sunday … "6" Saturday.

export type WeeklyOff = Record<string, "all" | number[]>;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Monday first, as the calendar shows them */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const ORD = ["1st", "2nd", "3rd", "4th", "5th"];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
/** which of its weekday the date is in its month: 1 for the 1st Saturday … 5 */
export const nthInMonth = (iso: string) => Math.ceil(Number(iso.slice(8, 10)) / 7);

/** Whether a date is a weekly off. */
export function isWeeklyOff(iso: string, off: WeeklyOff): boolean {
  const rule = off[String(weekdayOf(iso))];
  return rule === "all" || (Array.isArray(rule) && rule.includes(nthInMonth(iso)));
}

/** Tolerant read: only weekdays 0–6, "all" or weeks 1–5. */
export function readWeeklyOff(v: unknown): WeeklyOff | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: WeeklyOff = {};
  for (const [k, rule] of Object.entries(v)) {
    if (!/^[0-6]$/.test(k)) continue;
    if (rule === "all") out[k] = "all";
    else if (Array.isArray(rule)) { const weeks = [...new Set(rule.filter((n) => Number.isInteger(n) && n >= 1 && n <= 5))].sort(); if (weeks.length) out[k] = weeks.length === 5 ? "all" : weeks; }
  }
  return out;
}

/**
 * The weekly offs a "Working week" text means (Settings → Regional, e.g. "Mon – Sat (2nd & 4th Saturday Off)"), read
 * with the same rule as the rest of the dashboard (`working`: classActivity's workingDay).
 */
export function weeklyOffFromText(text: string, working: (date: string, day: string, setting: string) => boolean): WeeklyOff {
  const out: WeeklyOff = {};
  for (let d = 0; d < 7; d++) {
    const weeks = [1, 2, 3, 4, 5].filter((n) => !working(`2026-01-${String(7 * (n - 1) + 1).padStart(2, "0")}`, SHORT[d]!, text));
    if (weeks.length === 5) out[String(d)] = "all"; else if (weeks.length) out[String(d)] = weeks;
  }
  return out;
}

const ordinals = (weeks: number[]) => {
  const names = weeks.map((n) => ORD[n - 1]!);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}` : names[0]!;
};

/** "Sunday and the 2nd & 4th Saturday are off" */
export function weeklyOffSummary(off: WeeklyOff): string {
  const parts = WEEK_ORDER.flatMap((d) => {
    const rule = off[String(d)];
    if (!rule) return [];
    return [rule === "all" ? `every ${WEEKDAYS[d]}` : `the ${ordinals(rule)} ${WEEKDAYS[d]}`];
  });
  if (!parts.length) return "Every day is a working day";
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]!;
  return `Off on ${list}`;
}

/**
 * The same rules as a "Working week" text the rest of the system reads (Regional settings, the apps): the weekdays that
 * work at least some weeks, as a range ("Mon – Sat") when they run in a row, else a list ("Mon, Tue, Thu"), then the
 * partly-off days in brackets ("(2nd & 4th Saturday Off)").
 */
export function weeklyOffText(off: WeeklyOff): string {
  const working = WEEK_ORDER.filter((d) => off[String(d)] !== "all");
  if (!working.length) return "None";
  const idx = working.map((d) => WEEK_ORDER.indexOf(d));
  const inRow = idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  const days = inRow && working.length > 1 ? `${SHORT[working[0]!]} – ${SHORT[working[working.length - 1]!]}` : working.map((d) => SHORT[d]).join(", ");
  const notes = WEEK_ORDER.flatMap((d) => { const r = off[String(d)]; return Array.isArray(r) ? [`${ordinals(r)} ${WEEKDAYS[d]} Off`] : []; });
  return notes.length ? `${days} (${notes.join("; ")})` : days;
}
