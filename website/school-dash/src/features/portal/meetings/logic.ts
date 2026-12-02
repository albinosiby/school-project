// Pure logic of the staff portal's Parent meetings (/me/meetings). No React, no Firebase.
//   - Class meetings: the teacher app's `pm_meetings` (teacher-private, teacherId = staffId; meeting_models.dart Meeting,
//     meeting_schedule_screen.dart, LocalMeetingRepository.save). Scheduling / changing / deleting one makes the
//     `onClassMeetingForParents` function notify the class's parents (functions/parent.js).
//   - Parent bookings: `ptm_slots` the school office publishes per teacher and the `ptm_bookings/{slotId}` parents make
//     (contract 13.7; parent app FirebasePtmRepository). Teachers read their own, publish and withdraw their own open slots
//     (never one with a Scheduled booking) and cancel a booking on their own slot with a reason (cancelledBy "teacher");
//     onPtmBookingWritten tells the parent and frees the slot (firestore.rules teacherSlotOk / ptmSlotTaken).
//   - Chat meetings: `msg_meetings` scheduled from a parent conversation (see ../messages/logic.ts).
import { normalizeMeetLink } from "../messages/logic";
import { buildSlots, type SlotDoc, type SlotForm } from "@/features/people/studentLogic";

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

/** The teacher's booked meetings (upcoming soonest first, the rest latest first) and open future slots. */
export function bookingBoard(slots: PtmSlot[], bookings: PtmBooking[], staffId: string, now: number) {
  const mine = bookings.filter((b) => b.teacherId === staffId);
  const upcoming = mine.filter((b) => ["upcoming", "live"].includes(bookingState(b, now))).sort((a, b) => startMsOf(a) - startMsOf(b));
  const past = mine.filter((b) => !["upcoming", "live"].includes(bookingState(b, now))).sort((a, b) => startMsOf(b) - startMsOf(a));
  const taken = new Set(mine.filter((b) => b.status === "Scheduled").map((b) => b.slotId || b.id));
  const open = slots.filter((s) => s.teacherId === staffId && startMsOf(s) > now && !s.booked && !taken.has(s.id)).sort((a, b) => startMsOf(a) - startMsOf(b));
  return { upcoming, past, open };
}

/** A Scheduled booking holds the slot: it cannot be withdrawn until the booking is cancelled. */
export const slotTaken = (slotId: string, bookings: PtmBooking[]) => bookings.some((b) => (b.slotId || b.id) === slotId && b.status === "Scheduled");

export type TeacherSlotForm = Omit<SlotForm, "teacherId">;
export const blankSlotForm = (): TeacherSlotForm => ({ date: "", from: "15:00", count: "4", mins: "15", gap: "5", room: "", link: "", inPerson: true, virtual: false });
/**
 * The teacher's own Publish slots: the office's rules (studentLogic.buildSlots: 1–20 future slots of 5–120 minutes, a mode,
 * a room for in-person, an https link) for this teacher only, not overlapping their existing future slots.
 */
export function buildTeacherSlots(f: TeacherSlotForm, ctx: { staffId: string; teacher: string; slots: PtmSlot[]; now: number; when: (ms: number) => string }):
  { error: string } | { rows: SlotDoc[] } {
  const existing = ctx.slots.filter((s) => s.teacherId === ctx.staffId).map((s) => ({ teacherId: s.teacherId, startMs: startMsOf(s), mins: s.mins ?? 20 }));
  const r = buildSlots({ ...f, teacherId: ctx.staffId }, { staff: [{ id: ctx.staffId, name: ctx.teacher }], existing, now: ctx.now, when: ctx.when });
  return "error" in r ? { error: r.error.replace(`${ctx.teacher} already has`, "You already have") } : r;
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
/** Slots grouped by local day, in order. */
export function slotsByDay(slots: PtmSlot[]) {
  const out: { day: string; slots: PtmSlot[] }[] = [];
  for (const s of slots) {
    const d = new Date(startMsOf(s));
    const day = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    const g = out.find((x) => x.day === day);
    if (g) g.slots.push(s); else out.push({ day, slots: [s] });
  }
  return out;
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
