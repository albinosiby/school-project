// Pure logic of the staff portal's Parent meetings (/me/meetings). No React, no Firebase.
//   - Class meetings: the teacher app's `pm_meetings` (teacher-private, teacherId = staffId; meeting_models.dart Meeting,
//     meeting_schedule_screen.dart, LocalMeetingRepository.save). Scheduling / changing / deleting one makes the
//     `onClassMeetingForParents` function notify the class's parents (functions/parent.js).
//   - Parent requests: `ptm_requests` (contract 13.7a). A parent asks one of the child's teachers for a meeting; the teacher
//     schedules / reschedules it (room or Google Meet link), declines it, cancels it or marks it done, each with exactly the
//     fields firestore.rules allows (affectedKeys().hasOnly); onPtmRequestWritten tells the parent.
//   - Earlier slot bookings: `ptm_bookings` from the retired slot system (13.7), kept as history; a Scheduled one can still
//     be cancelled with a reason (cancelledBy "teacher").
//   - Chat meetings: `msg_meetings` scheduled from a parent conversation (see ../messages/logic.ts).
import { normalizeMeetLink } from "../messages/logic";

export type AgendaTopic = { title: string; mins: number; objective?: string; resource?: string | null };
export type ClassMeetingStatus = "draft" | "upcoming" | "completed";
export type ClassMeeting = {
  id: string; teacherId?: string; title: string; classId: string; audience?: string; category?: string; format?: string;
  date: string; time: string; mins?: number; venue?: string; link?: string; agenda?: AgendaTopic[]; rsvp?: number; total?: number; target?: number;
  file?: unknown; status?: string; invite?: boolean; whatsapp?: boolean; summary?: string; startedAt?: number; deleted?: boolean; updatedAt?: string;
};
export type PtmSlot = { id: string; teacherId: string; teacher?: string; start?: string; startMs?: number; mins?: number; modes?: string[]; room?: string; link?: string; booked?: boolean };
export type PtmBooking = {
  id: string; slotId?: string; teacherId: string; teacher?: string; studentId?: string; classId?: string; studentName?: string; parentUid?: string; parentName?: string;
  mode?: string; agenda?: string; start?: string; startMs?: number; mins?: number; room?: string; link?: string; status?: string; bookedAt?: string;
  minutes?: string; cancelledBy?: string; cancelReason?: string; cancelledAt?: string; joinedAt?: string;
};

export const CATEGORIES = ["PTM General", "Academic Review", "Orientation", "Exam Briefing"] as const;
export const DURATIONS = [30, 45, 60, 90] as const;
export const IN_PERSON = "In-Person Meeting";
export const ONLINE = "Online Meeting";
/** Join opens 10 minutes before the start (AppConstants.joinLeadTime, live_class_rules.dart joinLeadMinutes). */
export const JOIN_LEAD_MS = 10 * 60e3;

const pad = (n: number) => String(n).padStart(2, "0");
export const isInPerson = (m: Pick<ClassMeeting, "format">) => /person/i.test(m.format ?? "");
export const statusOf = (m: Pick<ClassMeeting, "status">): ClassMeetingStatus => (m.status === "draft" || m.status === "completed" ? m.status : "upcoming");

/** "HH:mm" + minutes, wrapping past midnight. */
export function addMins(time: string, mins: number) {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time;
  const t = (((h! * 60 + m! + mins) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}
/** "14:05" -> "2:05 PM" */
export function fmtTime(time: string) {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h)) return time;
  return `${h! % 12 || 12}:${pad(m || 0)} ${h! >= 12 ? "PM" : "AM"}`;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "27 Nov 2026" of an ISO day. */
export function fmtDay(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso;
}
export const dayParts = (iso: string) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso); return m ? { day: Number(m[2]), month: MONTHS[Number(m[1]) - 1]!.toUpperCase() } : null; };
export const spanLabel = (m: Pick<ClassMeeting, "time" | "mins">) => `${fmtTime(m.time)} – ${fmtTime(addMins(m.time, m.mins ?? 60))}`;

const dayDiff = (iso: string, today: string) => Math.round((Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
/** "Today", "Tomorrow", "In 3 days" (two weeks ahead at most), "Overdue" for a passed day, else "" (meetings_screen.dart _soon). */
export function soonLabel(date: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(date)) return "";
  const diff = dayDiff(date, today);
  if (diff < 0) return "Overdue";
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return diff <= 14 ? `In ${diff} days` : "";
}
const plusDays = (today: string, n: number) => { const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Upcoming (soonest first), drafts and completed (latest first), plus the header figures. */
export function classMeetingBoard(rows: ClassMeeting[], today: string) {
  const live = rows.filter((m) => m.deleted !== true);
  const key = (m: ClassMeeting) => `${m.date} ${m.time}`;
  const upcoming = live.filter((m) => statusOf(m) === "upcoming").sort((a, b) => key(a).localeCompare(key(b)));
  const drafts = live.filter((m) => statusOf(m) === "draft").sort((a, b) => key(a).localeCompare(key(b)));
  const completed = live.filter((m) => statusOf(m) === "completed").sort((a, b) => key(b).localeCompare(key(a)));
  const weekEnd = plusDays(today, 7);
  return { upcoming, drafts, completed, thisWeek: upcoming.filter((m) => m.date <= weekEnd).length };
}

export type ClassMeetingForm = {
  title: string; classId: string; category: string; online: boolean; venue: string; link: string; date: string; time: string; mins: number;
  agenda: string[]; invite: boolean;
};
export const blankClassMeeting = (today: string, classId = "", venue = ""): ClassMeetingForm => ({
  title: "", classId, category: CATEGORIES[0], online: false, venue, link: "", date: plusDays(today, 3), time: "10:00", mins: 60, agenda: [], invite: true,
});
export const formOf = (m: ClassMeeting): ClassMeetingForm => ({
  title: m.title, classId: m.classId, category: m.category || CATEGORIES[0], online: !isInPerson(m), venue: isInPerson(m) ? m.venue ?? "" : "",
  link: isInPerson(m) ? "" : m.link ?? "", date: m.date, time: m.time, mins: m.mins ?? 60, agenda: (m.agenda ?? []).map((a) => a.title).filter(Boolean),
  invite: m.invite !== false,
});

/** Inline errors of Schedule meeting. A draft only needs a title and a class (meeting_schedule_screen.dart _save). */
export function classMeetingErrors(f: ClassMeetingForm, now: Date, draft: boolean) {
  const e: Partial<Record<"title" | "classId" | "venue" | "link" | "date" | "agenda", string>> = {};
  if (!f.title.trim()) e.title = "Enter a title";
  else if (f.title.trim().length > 120) e.title = "Keep the title under 120 characters";
  if (!f.classId) e.classId = "Choose the class to invite";
  if (draft) return e;
  if (f.online) { if (!normalizeMeetLink(f.link)) e.link = f.link.trim() ? "Use a Google Meet link like https://meet.google.com/abc-defg-hij" : "Paste the Google Meet link"; }
  else if (!f.venue.trim()) e.venue = "Enter where parents should come";
  const start = new Date(`${f.date}T${f.time}:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !/^\d{2}:\d{2}$/.test(f.time) || isNaN(start.getTime())) e.date = "Choose a date and time";
  else if (start.getTime() < now.getTime()) e.date = "Choose a future date and time";
  if (!f.agenda.some((a) => a.trim())) e.agenda = "Add at least one agenda topic";
  return e;
}

/** The pm_meetings fields the form writes (Meeting.toJson; a new one also starts rsvp 0, target 90, no file or summary). */
export function classMeetingFields(f: ClassMeetingForm, ctx: { classLabel: string; total: number; draft: boolean }) {
  return {
    title: f.title.trim(), classId: f.classId, audience: `${ctx.classLabel} • All Parents`, category: f.category, format: f.online ? ONLINE : IN_PERSON,
    date: f.date, time: f.time, mins: f.mins, venue: f.online ? "Google Meet" : f.venue.trim(), link: f.online ? normalizeMeetLink(f.link) ?? f.link.trim() : "",
    agenda: f.agenda.map((t) => t.trim()).filter(Boolean).map((title) => ({ title, mins: 0, objective: "", resource: null })),
    total: ctx.total, status: (ctx.draft ? "draft" : "upcoming") as ClassMeetingStatus, invite: f.invite, whatsapp: false,
  };
}
export const newClassMeetingDefaults = () => ({ rsvp: 0, target: 90, file: null, summary: "", startedAt: 0 });

// ---- parent bookings (ptm_slots / ptm_bookings) -----------------------------------------------------------------

export const startMsOf = (x: { startMs?: number; start?: string }) => (typeof x.startMs === "number" && x.startMs > 0 ? x.startMs : Date.parse(x.start ?? "") || 0);
export const endMsOf = (x: { startMs?: number; start?: string; mins?: number }) => startMsOf(x) + (x.mins ?? 20) * 60e3;

export type BookingState = "upcoming" | "live" | "ended" | "cancelled" | "attended" | "missed";
/** Where a booking stands: Cancelled / Attended / Missed as the school recorded, else by the clock. */
export function bookingState(b: PtmBooking, now: number): BookingState {
  if (b.status === "Cancelled") return "cancelled";
  if (b.status === "Attended") return "attended";
  if (b.status === "Missed") return "missed";
  if (endMsOf(b) <= now) return "ended";
  return startMsOf(b) <= now ? "live" : "upcoming";
}
/** Join is open for a scheduled virtual meeting with a link, 10 minutes before the start until its end (Meeting.canJoinAt). */
export const canJoinBooking = (b: PtmBooking, now: number) =>
  b.mode === "Virtual" && !!b.link && (b.status ?? "Scheduled") === "Scheduled" && now >= startMsOf(b) - JOIN_LEAD_MS && now < endMsOf(b);

/** The teacher's earlier slot bookings: upcoming soonest first, the rest latest first. */
export function bookingBoard(bookings: PtmBooking[], staffId: string, now: number) {
  const mine = bookings.filter((b) => b.teacherId === staffId);
  const upcoming = mine.filter((b) => ["upcoming", "live"].includes(bookingState(b, now))).sort((a, b) => startMsOf(a) - startMsOf(b));
  const past = mine.filter((b) => !["upcoming", "live"].includes(bookingState(b, now))).sort((a, b) => startMsOf(b) - startMsOf(a));
  return { upcoming, past };
}

export const CANCEL_REASON_MAX = 500;
/** "" when the cancellation reason is fine (required, at most 500 characters: the parent sees it). */
export function cancelReasonError(reason: string) {
  const r = reason.trim();
  if (!r) return "Tell the parent why the meeting is cancelled";
  if (r.length > CANCEL_REASON_MAX) return `At most ${CANCEL_REASON_MAX} characters`;
  return "";
}
/** The ptm_bookings patch of a teacher cancellation (the store adds updatedAt / updatedBy). */
export const teacherCancelPatch = (reason: string, now = new Date().toISOString()) =>
  ({ status: "Cancelled", cancelledBy: "teacher", cancelReason: reason.trim(), cancelledAt: now });

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "4:30 PM" of an epoch ms in the browser's time zone. */
export const timeOfMs = (ms: number) => { const d = new Date(ms); return fmtTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`); };
/** "Thu 27 Nov, 4:30 PM" of an epoch ms in the browser's time zone. */
export function whenMs(ms: number) {
  if (!ms) return "";
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${timeOfMs(ms)}`;
}
// ---- parent meeting requests (ptm_requests, contract 13.7a) ---------------------------------------------------------

export type RequestMode = "In-Person" | "Virtual";
export type RequestStatus = "Requested" | "Scheduled" | "Declined" | "Cancelled" | "Completed";
export type PtmRequest = {
  id: string; studentId?: string; classId?: string; studentName?: string; teacherId: string; teacher?: string; parentUid?: string; parentName?: string;
  mode?: string; agenda?: string; preferred?: string; status?: string; requestedAt?: string;
  start?: string; startMs?: number; mins?: number; room?: string; link?: string; note?: string; scheduledAt?: string;
  declineReason?: string; declinedAt?: string; cancelledBy?: string; cancelReason?: string; cancelledAt?: string;
  minutes?: string; completedAt?: string; joinedAt?: string;
};

export const REQUEST_DURATIONS = [15, 20, 30, 45, 60] as const;
export const NOTE_MAX = 500;
export const ROOM_MAX = 120;
export const LINK_MAX = 500;
export const MINUTES_MAX = 2000;
export const REASON_MAX = 500;
export const MEET_NEW = "https://meet.google.com/new";
export const MEET_PREFIX = "https://meet.google.com/";
export const isVirtual = (mode?: string) => mode === "Virtual";

/** Open requests (oldest first), upcoming scheduled meetings (soonest first) and the rest (latest first). A Scheduled meeting
 *  whose start + length has passed counts as past (13.7a). */
export function requestBoard(rows: PtmRequest[], staffId: string, now: number) {
  const mine = rows.filter((r) => r.teacherId === staffId);
  const asked = (r: PtmRequest) => Date.parse(r.requestedAt ?? "") || 0;
  const requests = mine.filter((r) => (r.status ?? "Requested") === "Requested").sort((a, b) => asked(a) - asked(b));
  const upcoming = mine.filter((r) => r.status === "Scheduled" && endMsOf(r) > now).sort((a, b) => startMsOf(a) - startMsOf(b));
  const past = mine.filter((r) => !requests.includes(r) && !upcoming.includes(r))
    .sort((a, b) => (startMsOf(b) || asked(b)) - (startMsOf(a) || asked(a)));
  return { requests, upcoming, past };
}

export type ScheduleForm = { mode: RequestMode; date: string; time: string; mins: number; room: string; link: string; note: string };
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** The Schedule form of a request: a Scheduled one starts from its current time and place; a new one from the parent's mode,
 *  tomorrow at 15:00, 20 minutes. */
export function scheduleFormOf(r: PtmRequest, now: number, room = ""): ScheduleForm {
  const mode: RequestMode = isVirtual(r.mode) ? "Virtual" : "In-Person";
  if (r.status === "Scheduled" && startMsOf(r)) {
    const d = new Date(startMsOf(r));
    return { mode, date: localDate(d), time: localTime(d), mins: r.mins ?? 20, room: r.room ?? "", link: r.link ?? "", note: r.note ?? "" };
  }
  const d = new Date(now); d.setDate(d.getDate() + 1);
  return { mode, date: localDate(d), time: "15:00", mins: 20, room, link: "", note: "" };
}

/** Inline errors of the Schedule form (the rules: future start, 5–120 minutes, a room or a Meet link, note ≤ 500). */
export function scheduleErrors(f: ScheduleForm, now: number) {
  const e: Partial<Record<"date" | "mins" | "room" | "link" | "note", string>> = {};
  const start = new Date(`${f.date}T${f.time}:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !/^\d{2}:\d{2}$/.test(f.time) || isNaN(start.getTime())) e.date = "Choose a date and time";
  else if (start.getTime() <= now) e.date = "Choose a future date and time";
  if (!(Number.isInteger(f.mins) && f.mins >= 5 && f.mins <= 120)) e.mins = "Use 5–120 minutes";
  if (f.mode === "Virtual") {
    const link = normalizeMeetLink(f.link);
    if (!f.link.trim()) e.link = "Paste the Google Meet link";
    else if (!link || !link.startsWith(MEET_PREFIX) || link.length > LINK_MAX) e.link = "Use a Google Meet link like https://meet.google.com/abc-defg-hij";
  } else if (!f.room.trim()) e.room = "Enter where the parent should come";
  else if (f.room.trim().length > ROOM_MAX) e.room = `At most ${ROOM_MAX} characters`;
  if (f.note.trim().length > NOTE_MAX) e.note = `At most ${NOTE_MAX} characters`;
  return e;
}

/** The ptm_requests patch of schedule / reschedule (the store adds updatedAt / updatedBy). Exactly the keys the rules allow. */
export function schedulePatch(f: ScheduleForm, nowIso = new Date().toISOString()) {
  const start = new Date(`${f.date}T${f.time}:00`);
  const virtual = f.mode === "Virtual";
  return {
    status: "Scheduled", mode: f.mode, start: start.toISOString(), startMs: start.getTime(), mins: f.mins,
    room: virtual ? "" : f.room.trim(), link: virtual ? normalizeMeetLink(f.link) ?? f.link.trim() : "", note: f.note.trim(), scheduledAt: nowIso,
  };
}

/** "" when a decline / cancel reason is fine (1–500 characters: the parent sees it). */
export function reasonError(reason: string, empty: string) {
  const r = reason.trim();
  if (!r) return empty;
  if (r.length > REASON_MAX) return `At most ${REASON_MAX} characters`;
  return "";
}
export const declinePatch = (reason: string, now = new Date().toISOString()) => ({ status: "Declined", declineReason: reason.trim(), declinedAt: now });
/** Complete: minutes are optional (left out when empty), at most 2000 characters. */
export function completePatch(minutes: string, now = new Date().toISOString()): { status: "Completed"; completedAt: string; minutes?: string } {
  const m = minutes.trim();
  return m ? { status: "Completed", minutes: m, completedAt: now } : { status: "Completed", completedAt: now };
}

// ---- chat meetings (msg_meetings) ---------------------------------------------------------------------------------

/** Scheduled chat meetings until an hour after the start (ChatMeeting.past), then past / cancelled ones. */
export function chatMeetingBoard<T extends { date: string; time: string; status?: string; teacherId?: string }>(rows: T[], staffId: string, now: number) {
  const mine = rows.filter((m) => m.teacherId === staffId);
  const at = (m: T) => new Date(`${m.date}T${m.time || "00:00"}:00`).getTime() || 0;
  const upcoming = mine.filter((m) => m.status !== "cancelled" && at(m) + 3600e3 > now).sort((a, b) => at(a) - at(b));
  const past = mine.filter((m) => !upcoming.includes(m)).sort((a, b) => at(b) - at(a));
  return { upcoming, past };
}
