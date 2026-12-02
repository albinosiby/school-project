// Pure helpers of the teacher's own lesson plans (`ls_plans`) and syllabus progress log (`tk_syllabus`,
// `tk_syllabus_meta`), ported from the teacher app (mobile app/teacher/lib):
//   - modules/lessons/models/lesson_plan_models.dart (LessonPlan / LessonSession / LessonReview, fromJson + toJson,
//     suggestSessionDates),
//   - modules/lessons/bloc/lesson_plans_bloc.dart + _states.dart (mark a session, save, copy, send for review, plan code,
//     today's sessions),
//   - modules/lessons/screens/* (tabs, the editor's session tools, labels),
//   - modules/tasks/models/syllabus_models.dart, repositories/syllabus_repository.dart, bloc/syllabus_states.dart.
// Both stores are teacher-private (PrivateAdapter): same collection name, `teacherId` = staffId, and every write is the
// whole row plus the app's `stamp()` (teacherId, updatedAt, updatedBy).

// ---- types ---------------------------------------------------------------------------------------------------------
export type SessionStatus = "planned" | "taught" | "skipped";
export type ReviewState = "none" | "submitted" | "approved" | "changes";
export type Activity = { title: string; mins: number };
export type Session = {
  id: string; date: string; slot: string; focus: string; activities: Activity[]; homework: string; status: SessionStatus; note: string; taughtAt: string;
};
export type Review = { state: ReviewState; note: string; by: string; at: string; submittedAt: string };
/** an attachment (the app's FileRef.toJson) */
export type FileRef = { name: string; size: string; src?: string; kind?: string; url?: string; path?: string; contentType?: string; bytes?: number; durationMs?: number };
/** a lesson plan as the app models it (LessonPlan.fromJson) */
export type Plan = {
  id: string; code: string; cls: string; classId: string; subject: string; title: string; chapter: string; summary: string; outcomes: string[];
  sessions: Session[]; attachments: FileRef[]; draft: boolean; review: Review; copiedFrom: string; updatedAt: string; ord: number;
};
/** a raw `ls_plans` document */
export type PlanDoc = { id: string; teacherId?: string; [k: string]: unknown };

// ---- small readers (the app's _maps / _strs / _int) -----------------------------------------------------------------
type Json = Record<string, unknown>;
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const maps = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((e): e is Json => !!e && typeof e === "object" && !Array.isArray(e)) : []);
const strs = (v: unknown) => (Array.isArray(v) ? v.map((e) => str(e)).filter((s) => s.trim() !== "") : []);
const int = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : d);
const STATUSES: SessionStatus[] = ["planned", "taught", "skipped"];
const STATES: ReviewState[] = ["none", "submitted", "approved", "changes"];

export const EMPTY_REVIEW: Review = { state: "none", note: "", by: "", at: "", submittedAt: "" };

export const activityOf = (j: Json): Activity => ({ title: str(j.title), mins: int(j.mins, 10) });
export function sessionOf(j: Json): Session {
  return {
    id: str(j.id), date: str(j.date), slot: str(j.slot), focus: str(j.focus), activities: maps(j.activities).map(activityOf), homework: str(j.homework),
    status: STATUSES.includes(j.status as SessionStatus) ? (j.status as SessionStatus) : "planned", note: str(j.note), taughtAt: str(j.taughtAt),
  };
}
export function reviewOf(v: unknown): Review {
  if (!v || typeof v !== "object") return { ...EMPTY_REVIEW };
  const j = v as Json;
  return { state: STATES.includes(j.state as ReviewState) ? (j.state as ReviewState) : "none", note: str(j.note), by: str(j.by), at: str(j.at), submittedAt: str(j.submittedAt) };
}
/** FileRef.sizeLabel */
export const sizeLabel = (bytes?: number) => (!bytes || bytes <= 0 ? "" : bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);
/** FileRef.fromJson: a missing size label comes from the byte count */
export function fileRefOf(j: Json): FileRef {
  const bytes = int(j.bytes);
  return {
    name: str(j.name), size: str(j.size) || sizeLabel(bytes), src: str(j.src), kind: str(j.kind), url: str(j.url), path: str(j.path),
    contentType: str(j.contentType), bytes, durationMs: int(j.durationMs),
  };
}
/** FileRef.toJson: name and size always, the rest only when set */
export function fileRefJson(f: FileRef) {
  const out: Json = { name: f.name, size: f.size };
  for (const k of ["src", "kind", "url", "path", "contentType"] as const) if (f[k]) out[k] = f[k];
  if ((f.bytes ?? 0) > 0) out.bytes = f.bytes;
  if ((f.durationMs ?? 0) > 0) out.durationMs = f.durationMs;
  return out;
}

/** LessonPlan.fromJson, including plans saved before sessions existed (one session per milestone, objectives → outcomes) */
export function planOf(j: PlanDoc): Plan {
  let sessions = maps(j.sessions).map(sessionOf);
  let outcomes = strs(j.outcomes);
  if (!sessions.length && (Array.isArray(j.milestones) || Array.isArray(j.activities))) {
    const ms = maps(j.milestones);
    const acts = maps(j.activities).map(activityOf);
    sessions = Array.from({ length: ms.length || 1 }, (_, i) => ({
      id: `s${i + 1}`, date: i === 0 ? str(j.date) : "", slot: "", focus: ms.length ? str(ms[i]!.title) : str(j.title),
      activities: i === 0 ? acts : [], homework: "", status: ms.length && ms[i]!.done === true ? "taught" : "planned", note: "", taughtAt: "",
    }));
  }
  if (!outcomes.length) {
    outcomes = [...maps(j.objectives).map((o) => str(o.title)), ...(str(j.outcome).trim() ? [str(j.outcome)] : [])].filter((s) => s.trim() !== "");
  }
  return {
    id: str(j.id), code: str(j.code), cls: str(j.cls), classId: str(j.classId), subject: str(j.subject), title: str(j.title),
    chapter: str(j.chapter ?? j.ncert), summary: str(j.summary), outcomes, sessions, attachments: maps(j.attachments).map(fileRefOf),
    draft: j.draft === true, review: reviewOf(j.review), copiedFrom: str(j.copiedFrom), updatedAt: str(j.updatedAt), ord: typeof j.ord === "number" ? j.ord : 0,
  };
}

// ---- derived figures ------------------------------------------------------------------------------------------------
export const taughtCount = (p: Pick<Plan, "sessions">) => p.sessions.filter((s) => s.status === "taught").length;
/** sessions that still count (skipped ones do not) */
export const plannedCount = (p: Pick<Plan, "sessions">) => p.sessions.filter((s) => s.status !== "skipped").length;
export const progressOf = (p: Pick<Plan, "sessions">) => (plannedCount(p) === 0 ? 0 : taughtCount(p) / plannedCount(p));
export const isCompleted = (p: Pick<Plan, "sessions" | "draft">) => !p.draft && plannedCount(p) > 0 && taughtCount(p) >= plannedCount(p);
/** published and not finished */
export const isActive = (p: Pick<Plan, "sessions" | "draft">) => !p.draft && !isCompleted(p);
export const sessionMins = (s: Pick<Session, "activities">) => s.activities.reduce((a, e) => a + e.mins, 0);

/** LessonPlan.toJson: every field the app writes, plus what the dashboard lists without reading sessions */
export function planJson(p: Plan) {
  return {
    code: p.code, cls: p.cls, classId: p.classId, subject: p.subject, title: p.title, chapter: p.chapter, summary: p.summary, outcomes: p.outcomes,
    sessions: p.sessions.map((s) => ({
      id: s.id, date: s.date, slot: s.slot, focus: s.focus, activities: s.activities.map((a) => ({ title: a.title, mins: a.mins })), homework: s.homework,
      status: s.status, note: s.note, taughtAt: s.taughtAt,
    })),
    attachments: p.attachments.map(fileRefJson), draft: p.draft,
    review: { state: p.review.state, note: p.review.note, by: p.review.by, at: p.review.at, submittedAt: p.review.submittedAt },
    copiedFrom: p.copiedFrom,
    stage: isCompleted(p) ? "completed" : p.draft ? "draft" : "active",
    sessionCount: plannedCount(p), taughtCount: taughtCount(p),
  };
}
/** the app's `stamp()` on a full row (the store adds updatedAt / updatedBy) */
export const planWrite = (p: Plan, staffId: string) => ({ ...planJson(p), teacherId: staffId });
/** the body of a new plan (DataStore.add: the row plus `ord`, microseconds, newest first) */
export const newPlanBody = (p: Plan, staffId: string, now = Date.now()) => ({ ...planWrite(p, staffId), ord: now * 1000 });
/** DataStore.add id for `ls_plans`: uid('ls_') */
export const newPlanId = () => `ls__${Date.now().toString(36)}${Math.floor(Math.random() * (1 << 20)).toString(36)}`;

/** the teacher's own plans, newest first (sortByOrd) */
export function ownPlans(rows: PlanDoc[], staffId: string) {
  return rows.filter((r) => r.teacherId === staffId).map(planOf).sort((a, b) => b.ord - a.ord);
}

/** "LP-M10B-03": the subject's initial, the class without dashes and the subject's plan number */
export function planCode(plans: Pick<Plan, "subject">[], p: Pick<Plan, "subject" | "cls">) {
  const n = plans.filter((x) => x.subject === p.subject).length + 1;
  return `LP-${p.subject ? p.subject[0]!.toUpperCase() : "X"}${p.cls.replace(/-/g, "")}-${String(n).padStart(2, "0")}`;
}

/** the next session still to teach: dated today or later first, then an undated one, then any open one */
export function nextSession(p: Pick<Plan, "sessions">, today: string) {
  const open = p.sessions.filter((s) => s.status === "planned");
  return open.find((s) => s.date >= today) ?? open.find((s) => !s.date) ?? open[0];
}

// ---- list -----------------------------------------------------------------------------------------------------------
export type Tab = "active" | "drafts" | "review" | "completed";
export const TABS: [Tab, string][] = [["active", "Active"], ["drafts", "Drafts"], ["review", "In review"], ["completed", "Completed"]];
export function inTab(p: Plan, t: Tab) {
  if (t === "drafts") return p.draft;
  if (t === "review") return p.review.state === "submitted" || p.review.state === "changes";
  if (t === "completed") return isCompleted(p);
  return isActive(p);
}
export const matchesQuery = (p: Plan, q: string) => `${p.title} ${p.chapter} ${p.cls} ${p.subject} ${p.code}`.toLowerCase().includes(q.trim().toLowerCase());
/** a tab's plans by the date of their next session (as the app sorts: undated first, plans with none left last) */
export function tabPlans(plans: Plan[], t: Tab, today: string) {
  return plans.filter((p) => inTab(p, t)).sort((a, b) => (nextSession(a, today)?.date ?? "9").localeCompare(nextSession(b, today)?.date ?? "9"));
}
export const slotOrder = (slot: string, d = 99) => { const n = parseInt(slot.replace(/\D/g, ""), 10); return Number.isNaN(n) ? d : n; };
/** today's sessions across published plans, in period order */
export function todaySessions(plans: Plan[], today: string) {
  return plans.filter((p) => !p.draft).flatMap((plan) => plan.sessions.filter((s) => s.date === today).map((session) => ({ plan, session })))
    .sort((a, b) => slotOrder(a.session.slot) - slotOrder(b.session.slot));
}

// ---- review -----------------------------------------------------------------------------------------------------------
export const REVIEW_LABEL: Record<ReviewState, string> = { none: "", submitted: "In review", approved: "Approved", changes: "Changes asked" };
/** a published plan never sent, or sent back with changes, can be sent */
export const canSubmit = (p: Pick<Plan, "draft" | "review">) => !p.draft && (p.review.state === "none" || p.review.state === "changes");
/** LessonPlanReviewRequested: published, review reset to submitted now */
export const sentForReview = (p: Plan, now = new Date().toISOString()): Plan => ({ ...p, draft: false, review: { ...EMPTY_REVIEW, state: "submitted", submittedAt: now } });

// ---- sessions ---------------------------------------------------------------------------------------------------------
/** LessonSessionMarked: taught (with the note), skipped or reopened; taughtAt only while taught */
export function markSession(p: Plan, sessionId: string, status: SessionStatus, note?: string, now = new Date().toISOString()): Plan {
  return { ...p, sessions: p.sessions.map((s) => (s.id === sessionId ? { ...s, status, note: note ?? s.note, taughtAt: status === "taught" ? now : "" } : s)) };
}
export function markMessage(next: Plan, status: SessionStatus) {
  return status === "taught" ? (isCompleted(next) ? "All sessions taught — plan completed" : "Marked as taught") : status === "skipped" ? "Session skipped" : "Session reopened";
}

// ---- dates, bells and slots -------------------------------------------------------------------------------------------
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad = (n: number) => String(n).padStart(2, "0");
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const noon = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
export const addDays = (iso: string, n: number) => { const d = noon(iso); d.setDate(d.getDate() + n); return isoOf(d); };
/** ISO weekday (Mon 1 … Sun 7) */
export const weekdayOf = (iso: string) => { const d = noon(iso).getDay(); return d === 0 ? 7 : d; };
/** "Today", "Tomorrow", "Yesterday", "Tue 25 Nov", or "No date" */
export function sessionDay(iso: string, today: string) {
  if (!iso) return "No date";
  const d = noon(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  if (iso === addDays(today, -1)) return "Yesterday";
  return `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
}
/** "MMM d" of an ISO date or instant ("Dec 4"), "" when invalid */
export function shortDate(iso?: string | null) {
  const d = new Date(String(iso ?? ""));
  return !iso || Number.isNaN(d.getTime()) ? "" : `${MON[d.getMonth()]} ${d.getDate()}`;
}
/** "09:40 AM" (the app's fmtTime, hh:mm a) */
export function fmtTime(hhmm: string) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${pad(h % 12 === 0 ? 12 : h % 12)}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** one bell of the school day, as the app's `kSlots`: teaching rows P1…, breaks/gaps BREAK1… */
export type BellSlot = { id: string; label: string; start: string; end: string; isBreak: boolean };
export function bellSlotsOf(rows: { label: string; from: string; to: string; break?: boolean; gap?: boolean }[]): BellSlot[] {
  let period = 0, pause = 0;
  return rows.filter((r) => /^([01]\d|2[0-3]):[0-5]\d$/.test(r.from) && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.to)).map((r) => {
    const rest = r.break === true || r.gap === true;
    return { id: rest ? `BREAK${++pause}` : `P${++period}`, label: r.label, start: r.from, end: r.to, isBreak: rest };
  });
}
/** "Period 2 · 09:40 AM" for a slot id ("P2"), "" when none */
export function slotLabel(slot: string, bells: BellSlot[]) {
  if (!slot) return "";
  const s = bells.find((b) => b.id === slot);
  const name = s?.label || `Period ${slot.replace(/\D/g, "")}`;
  return s?.start ? `${name} · ${fmtTime(s.start)}` : name;
}
/** a period of today that has already started (new sessions should not land on it) */
export function periodPassed(date: string, slot: string, bells: BellSlot[], now: Date) {
  if (date !== isoOf(now)) return false;
  const m = /^(\d{1,2}):(\d{2})/.exec(bells.find((b) => b.id === slot)?.start ?? "");
  return !!m && now.getHours() * 60 + now.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
}

export type TimetableSlot = { day: number; slot: string };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** (weekday, slot) of the teacher's own periods of a class and subject (LessonPlansState.slotsFor) */
export function slotsFor(periods: { classId?: string; grade?: string; section?: string; day: string; period: number | string; subject: string }[], classId: string, subject: string): TimetableSlot[] {
  return periods.filter((p) => (p.classId || `cls_${p.grade ?? ""}${p.section ?? ""}`) === classId && String(p.subject).toLowerCase() === subject.toLowerCase())
    .map((p) => ({ day: DAYS.indexOf(p.day) + 1, slot: `P${Number(p.period) || parseInt(String(p.period).replace(/\D/g, ""), 10) || 1}` }))
    .filter((p) => p.day > 0);
}
/** "Mon P1 · Wed P3" */
export const periodsSummary = (slots: TimetableSlot[]) => [...slots].sort((a, b) => a.day - b.day || a.slot.localeCompare(b.slot)).map((s) => `${DAYS[s.day - 1]} ${s.slot}`).join(" · ");

/** suggestSessionDates: the teacher's periods of the class and subject in order from `from`, skipping `taken` ("date|slot") */
export function suggestSessionDates({ periods, from, count, taken = new Set<string>(), maxDays = 120, skip }: {
  periods: TimetableSlot[]; from: string; count: number; taken?: Set<string>; maxDays?: number; skip?: (date: string, slot: string) => boolean;
}) {
  const out: { date: string; slot: string }[] = [];
  if (!/^\d{4}-\d{2}-\d{2}/.test(from) || !periods.length || count <= 0) return out;
  const sorted = [...periods].sort((a, b) => slotOrder(a.slot, 0) - slotOrder(b.slot, 0));
  for (let d = 0; d < maxDays && out.length < count; d++) {
    const iso = addDays(from, d), wd = weekdayOf(iso);
    for (const p of sorted) {
      if (p.day !== wd || taken.has(`${iso}|${p.slot}`) || skip?.(iso, p.slot)) continue;
      out.push({ date: iso, slot: p.slot });
      if (out.length >= count) break;
    }
  }
  return out;
}

export const blankSession = (id: string, date = "", slot = ""): Session => ({ id, date, slot, focus: "", activities: [], homework: "", status: "planned", note: "", taughtAt: "" });
/** a free session id `s{n}` (n from `start`, skipping ids in use) */
export function freeSessionIds(sessions: Pick<Session, "id">[], n: number, start = sessions.length + 1) {
  const used = new Set(sessions.map((s) => s.id));
  const out: string[] = [];
  for (let i = start; out.length < n; i++) if (!used.has(`s${i}`)) { out.push(`s${i}`); used.add(`s${i}`); }
  return out;
}
/** the editor's "Add a session" / "Add 5": dated from the timetable after the last dated one (or from today) */
export function addSessions(sessions: Session[], n: number, opts: { periods: TimetableSlot[]; today: string; skip?: (date: string, slot: string) => boolean; nextId?: number }) {
  const taken = new Set(sessions.filter((s) => s.date).map((s) => `${s.date}|${s.slot}`));
  const last = sessions.map((s) => s.date).filter(Boolean).reduce((a, b) => (b > a ? b : a), "");
  const from = !last || last < opts.today ? opts.today : last;
  const dates = suggestSessionDates({ periods: opts.periods, from, count: n, taken, skip: opts.skip });
  const ids = freeSessionIds(sessions, n, opts.nextId);
  return { sessions: [...sessions, ...ids.map((id, i) => blankSession(id, dates[i]?.date ?? "", dates[i]?.slot ?? ""))], dated: dates.length };
}
/** "Re-date": every session not taught yet gets the next timetable periods from today, in order */
export function redate(sessions: Session[], opts: { periods: TimetableSlot[]; today: string; skip?: (date: string, slot: string) => boolean }) {
  const open = sessions.filter((s) => s.status === "planned").length;
  const dates = suggestSessionDates({ periods: opts.periods, from: opts.today, count: open, skip: opts.skip });
  if (!dates.length) return null;
  let i = 0;
  return sessions.map((s) => (s.status === "planned" && i < dates.length ? { ...s, date: dates[i]!.date, slot: dates[i++]!.slot } : s));
}
export function addSessionsMessage(n: number, dated: number, subject: string, cls: string) {
  if (dated >= n) return "";
  return dated === 0 ? `No ${subject} periods for ${cls} in your timetable — pick dates yourself.` : `Only ${dated} timetable periods found; date the rest yourself.`;
}

// ---- the editor -------------------------------------------------------------------------------------------------------
export type PlanForm = {
  classId: string; subject: string; title: string; chapter: string; summary: string; outcomes: string[]; sessions: Session[]; attachments: FileRef[];
};
export const formOf = (p: Plan): PlanForm => ({
  classId: p.classId, subject: p.subject, title: p.title, chapter: p.chapter, summary: p.summary, outcomes: [...p.outcomes], sessions: [...p.sessions], attachments: [...p.attachments],
});
export type FormErrors = Partial<Record<"classId" | "title" | "sessions", string>>;
export function validatePlan(f: PlanForm, draft: boolean): FormErrors {
  const e: FormErrors = {};
  if (!f.classId || !f.subject) e.classId = "Choose the class and subject";
  if (f.title.trim().length < 3) e.title = "Enter a title (min 3 characters)";
  if (!draft && !f.sessions.length) e.sessions = "Add at least one session";
  return e;
}
const blankPlan = (): Plan => ({
  id: "", code: "", cls: "", classId: "", subject: "", title: "", chapter: "", summary: "", outcomes: [], sessions: [], attachments: [], draft: false,
  review: { ...EMPTY_REVIEW }, copiedFrom: "", updatedAt: "", ord: 0,
});
/** the plan the editor saves: an edited plan that was approved / sent goes back to "not sent"; one with changes asked keeps the note */
export function savedPlan(f: PlanForm, opts: { existing?: Plan; draft: boolean; clsLabel: string }): Plan {
  const base = opts.existing ?? blankPlan();
  return {
    ...base, cls: opts.clsLabel, classId: f.classId || base.classId, subject: f.subject, title: f.title.trim(), chapter: f.chapter.trim(), summary: f.summary.trim(),
    outcomes: f.outcomes, sessions: f.sessions, attachments: f.attachments, draft: opts.draft,
    review: base.review.state === "changes" ? base.review : { ...EMPTY_REVIEW },
  };
}

/** LessonPlanCopied: the plan for another section, sessions re-dated from that class's timetable, as a draft never sent */
export function copiedPlan(p: Plan, target: { cls: string; classId: string }, dates: { date: string; slot: string }[]): Plan {
  return {
    ...p, id: "", cls: target.cls, classId: target.classId, draft: true, review: { ...EMPTY_REVIEW }, copiedFrom: p.id,
    sessions: p.sessions.map((s, i) => ({ ...blankSession(`s${i + 1}`, dates[i]?.date ?? "", dates[i]?.slot ?? ""), focus: s.focus, activities: s.activities, homework: s.homework })),
  };
}

// ---- syllabus progress log ----------------------------------------------------------------------------------------------
export type Topic = { name: string; done: number; total: number };
export type Division = { id: string; cls: string; subject: string; hours: number; labs: number; lag: number; note: string; remedial?: string; topics: Topic[]; ord: number };
export type SyllabusMeta = { status: string; target: number; due?: string; submittedAt?: string };
export type SyllabusDoc = { id: string; teacherId?: string; [k: string]: unknown };

export const topicComplete = (t: Topic) => t.total > 0 && t.done >= t.total;
export const topicPct = (t: Topic) => (t.total === 0 ? 0 : Math.round((t.done * 100) / t.total));
export const topicOf = (j: Json): Topic => ({ name: typeof j.name === "string" ? j.name : "", done: int(j.done), total: int(j.total) });
export function divisionOf(j: SyllabusDoc): Division {
  return {
    id: str(j.id), cls: str(j.cls), subject: str(j.subject), hours: int(j.hours), labs: int(j.labs), lag: int(j.lag), note: typeof j.note === "string" ? j.note : "",
    remedial: typeof j.remedial === "string" ? j.remedial : undefined, topics: maps(j.topics).map(topicOf), ord: typeof j.ord === "number" ? j.ord : 0,
  };
}
export function metaOf(j?: Json): SyllabusMeta {
  const t = int(j?.target);
  return { status: typeof j?.status === "string" ? j.status : "draft", target: t === 0 ? 80 : t, due: typeof j?.due === "string" ? j.due : undefined, submittedAt: typeof j?.submittedAt === "string" ? j.submittedAt : undefined };
}
/** the single meta document: the app's `tk_syllabus_meta` row, stored per teacher as `tk_syllabus_meta_{staffId}` */
export const metaDocId = (staffId: string) => `tk_syllabus_meta_${staffId}`;
/** the teacher's divisions (newest first) and the meta row, from the raw `tk_syllabus` / `tk_syllabus_meta` docs */
export function syllabusOf(divisions: SyllabusDoc[], metas: SyllabusDoc[], staffId: string) {
  const meta = metas.find((m) => m.teacherId === staffId && m.id === metaDocId(staffId));
  return {
    divisions: divisions.filter((d) => d.teacherId === staffId).map(divisionOf).sort((a, b) => b.ord - a.ord),
    meta: metaOf(meta), metaExists: !!meta,
  };
}
export function syllabusTotals(divisions: Division[], meta: SyllabusMeta) {
  const done = divisions.reduce((a, d) => a + d.topics.reduce((b, t) => b + t.done, 0), 0);
  const total = divisions.reduce((a, d) => a + d.topics.reduce((b, t) => b + t.total, 0), 0);
  const pct = total === 0 ? 0 : Math.round((done * 100) / total);
  return { done, total, pct, diff: pct - meta.target, hours: divisions.reduce((a, d) => a + d.hours, 0), labs: divisions.reduce((a, d) => a + d.labs, 0) };
}
/** logPeriod: one more period for a topic (and one more hour); null when the topic is unknown or already complete */
export function logPeriodPatch(d: Division, i: number) {
  const t = d.topics[i];
  if (!t || topicComplete(t)) return null;
  return { topics: d.topics.map((x, j) => ({ name: x.name, done: j === i ? x.done + 1 : x.done, total: x.total })), hours: d.hours + 1 };
}
/** setSubmitted: submitted now, or back to draft (submittedAt null) */
export const submissionPatch = (submitted: boolean, now = new Date().toISOString()) => ({ status: submitted ? "submitted" : "draft", submittedAt: submitted ? now : null });
