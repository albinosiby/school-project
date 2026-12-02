// Pure helpers of the parent chat (no React, no Firebase): attachments and meeting cards on msg_messages, and the
// chat meetings (msg_meetings) a teacher schedules from a thread. Mirrors the teacher app:
//   - MessagesAdapter._attachment / _meeting (store_adapters.dart): `attachment` = {kind, name, bytes, url, path, contentType}
//     and `meeting` = {id, threadId, date, time, link, note, status, createdAt, updatedAt} travel as maps on the message;
//   - ChatMediaRepository.upload: Storage `schools/{sid}/chat/{threadId}/att_…` (storage.rules: the thread's teacher and
//     guardians, ≤ 15 MB, images, audio, PDF, Office and plain text) and `contentTypeOf` by file extension;
//   - LocalMessageRepository.send: several files go as one message each, the text rides on the first;
//   - MeetingsAdapter.write: the msg_meetings doc (firestore.rules meetingMatchesThread).
import type { MessageDoc, ThreadDoc } from "../exams";

export type ChatAttachment = { kind: "image" | "file" | "audio"; name: string; bytes: number; url: string; path: string; contentType: string; durationMs?: number };
export type ChatMeetingCard = { id: string; threadId: string; date: string; time: string; link: string; note: string; status: "scheduled" | "cancelled"; createdAt: string; updatedAt: string };
export type ChatMessage = MessageDoc & { attachment?: ChatAttachment; meeting?: ChatMeetingCard };

/** msg_meetings: a Google Meet the teacher scheduled from a parent chat (MeetingsAdapter.write). */
export type ChatMeetingDoc = {
  id: string; threadId: string; studentId: string; studentName?: string; parentUids: string[]; teacher?: string; guardian?: string;
  teacherId: string; date: string; time: string; startsAt?: string; link: string; note?: string; status: string;
  createdAt?: string; createdBy?: string; reminders?: Record<string, boolean>; updatedAt?: string;
};

export const MAX_CHAT_BYTES = 15 * 1024 * 1024;
export const MAX_FILES_PER_SEND = 10;

const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic",
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", m4a: "audio/mp4", aac: "audio/aac", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav",
};
/** The `accept` list of the file picker (same set as the app's picker and storage.rules chatFile()). */
export const CHAT_ACCEPT = ["image/*", ...Object.keys(TYPES).map((e) => `.${e}`)].join(",");

/** MIME type of a chat file: by extension like the app's `contentTypeOf`, else what the browser reported. */
export function chatContentType(name: string, browserType = "") {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return TYPES[ext] ?? (browserType || "application/octet-stream");
}
/** storage.rules chatFile(): images, audio, PDF, Office documents and plain text. */
export function chatTypeAllowed(contentType: string) {
  return /^image\//.test(contentType) || /^audio\//.test(contentType) || Object.values(TYPES).includes(contentType);
}
export const attachmentKind = (contentType: string): ChatAttachment["kind"] =>
  contentType.startsWith("image/") ? "image" : contentType.startsWith("audio/") ? "audio" : "file";

/** Why a picked file cannot be sent ("" when it can). */
export function chatFileProblem(file: { name: string; size: number; type?: string }) {
  if (!file.size) return `${file.name} is empty.`;
  if (file.size > MAX_CHAT_BYTES) return `${file.name} is larger than 15 MB.`;
  if (!chatTypeAllowed(chatContentType(file.name, file.type))) return `${file.name}: only photos, PDFs, Office documents, text and audio can be sent.`;
  return "";
}

/** "820 KB", "2.4 MB" (FileRef.sizeLabel). */
export const sizeLabel = (bytes: number) => (bytes <= 0 ? "" : bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);

/** Storage path of a chat upload (ChatMediaRepository.upload). */
export const chatStoragePath = (schoolId: string, threadId: string, id: string) => `schools/${schoolId}/chat/${threadId}/${id}`;
export const attachmentId = (now = Date.now(), rand = Math.random()) => `att_${now.toString(36)}${Math.floor(rand * (1 << 20)).toString(36)}`;

type ThreadIds = Pick<ThreadDoc, "id" | "studentId" | "teacherId" | "parentUids">;
/** A teacher message of a thread (firestore.rules messageMatchesThread): text, and optionally one attachment or a meeting card. */
export function chatMessageDoc(thread: ThreadIds, uid: string, teacherName: string, text: string, now: string, extra: { attachment?: ChatAttachment; meeting?: ChatMeetingCard } = {}) {
  return {
    threadId: thread.id, studentId: thread.studentId, teacherId: thread.teacherId, parentUids: [...thread.parentUids], from: "teacher" as const, uid, name: teacherName,
    text: text.trim(), at: now,
    ...(extra.attachment ? { attachment: extra.attachment } : {}),
    ...(extra.meeting ? { meeting: extra.meeting } : {}),
  };
}

/** What to send for a text and the uploaded files: the text with the first file, then one message per further file. */
export function outgoingMessages(text: string, files: ChatAttachment[]): { text: string; attachment?: ChatAttachment }[] {
  if (!files.length) return text.trim() ? [{ text }] : [];
  return files.map((attachment, i) => ({ text: i === 0 ? text : "", attachment }));
}

/** The one-line preview of a message in the thread list (the push body's wording, functions/parent.js messagePreview). */
export function messagePreview(m: Pick<ChatMessage, "text" | "attachment" | "meeting">) {
  const text = String(m.text ?? "").replace(/\s+/g, " ").trim();
  if (m.attachment && typeof m.attachment === "object") {
    const kind = m.attachment.kind === "image" ? "📷 Photo" : m.attachment.kind === "audio" ? "🎤 Voice note" : `📎 ${m.attachment.name || "File"}`;
    return text ? `${kind} · ${text}` : kind;
  }
  if (m.meeting && typeof m.meeting === "object") return text || "📅 Meeting";
  return text;
}

/** A message map's attachment when it is a usable upload (has a URL). */
export function attachmentOf(m: { attachment?: unknown }): ChatAttachment | undefined {
  const a = m.attachment as Partial<ChatAttachment> | undefined;
  if (!a || typeof a !== "object" || !a.url) return undefined;
  const contentType = String(a.contentType ?? "");
  const kind = a.kind === "image" || a.kind === "audio" || a.kind === "file" ? a.kind : attachmentKind(contentType);
  return { kind, name: String(a.name ?? "File"), bytes: Number(a.bytes) || 0, url: String(a.url), path: String(a.path ?? ""), contentType, ...(a.durationMs ? { durationMs: Number(a.durationMs) } : {}) };
}

// ---- chat meetings -------------------------------------------------------------------------------------------

const MEET_CODE = /^(?:https?:\/\/)?meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[?#/].*)?$/i;
const MEET_LOOKUP = /^(?:https?:\/\/)?meet\.google\.com\/lookup\/([A-Za-z0-9_-]+)(?:[?#].*)?$/i;
/** The https form of a valid Google Meet link (code lower-cased, query dropped), or null (live_class_rules.dart normalizeMeetLink). */
export function normalizeMeetLink(input: string) {
  const s = input.trim();
  const code = MEET_CODE.exec(s);
  if (code) return `https://meet.google.com/${code[1]!.toLowerCase()}`;
  const lookup = MEET_LOOKUP.exec(s);
  return lookup ? `https://meet.google.com/lookup/${lookup[1]}` : null;
}

export type ChatMeetingForm = { threadId: string; date: string; time: string; link: string; note: string };
/** Inline errors of the schedule-meeting form (empty object when valid). */
export function chatMeetingErrors(f: ChatMeetingForm, now: Date) {
  const e: Partial<Record<keyof ChatMeetingForm, string>> = {};
  if (!f.threadId) e.threadId = "Choose a conversation";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = "Choose a date";
  if (!/^\d{2}:\d{2}$/.test(f.time)) e.time = "Choose a time";
  else if (!e.date && new Date(`${f.date}T${f.time}:00`).getTime() <= now.getTime()) e.time = "Choose a time in the future";
  if (!f.link.trim()) e.link = "Paste the Google Meet link";
  else if (!normalizeMeetLink(f.link)) e.link = "Use a Google Meet link like https://meet.google.com/abc-defg-hij";
  if (f.note.length > 300) e.note = "Keep the note under 300 characters";
  return e;
}

/** UTC instant of a local date + time (the reminder scheduler's `startsAt`). */
export const startsAtOf = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();

/** A new msg_meetings doc for a thread (MeetingsAdapter.write: thread ids and guardians copied, reminders cleared). */
export function chatMeetingDoc(thread: ThreadDoc, f: Omit<ChatMeetingForm, "threadId">, ctx: { uid: string; now: string }) {
  return {
    threadId: thread.id, studentId: thread.studentId, studentName: thread.studentName ?? "", parentUids: [...thread.parentUids],
    teacher: thread.teacher ?? "", guardian: thread.guardian ?? "", teacherId: thread.teacherId,
    date: f.date, time: f.time, startsAt: startsAtOf(f.date, f.time), link: normalizeMeetLink(f.link) ?? f.link.trim(), note: f.note.trim(),
    status: "scheduled", createdAt: ctx.now, createdBy: ctx.uid, reminders: {},
  };
}
/** Reschedule patch: a new date or time restarts the reminders. */
export function chatMeetingReschedule(m: ChatMeetingDoc, f: Omit<ChatMeetingForm, "threadId">) {
  const moved = m.date !== f.date || m.time !== f.time;
  return {
    date: f.date, time: f.time, startsAt: startsAtOf(f.date, f.time), link: normalizeMeetLink(f.link) ?? f.link.trim(), note: f.note.trim(), status: "scheduled",
    ...(moved ? { reminders: {} } : {}),
  };
}
export const chatMeetingCancel = () => ({ status: "cancelled" });

/** The card a meeting message carries (ChatMeeting.toJson). */
export function meetingCard(id: string, m: Pick<ChatMeetingDoc, "threadId" | "date" | "time" | "link" | "note" | "status" | "createdAt" | "updatedAt">, now: string): ChatMeetingCard {
  return {
    id, threadId: m.threadId, date: m.date, time: m.time, link: m.link, note: m.note ?? "",
    status: m.status === "cancelled" ? "cancelled" : "scheduled", createdAt: m.createdAt ?? now, updatedAt: now,
  };
}
export const MEETING_TEXT = { scheduled: "📅 Meeting scheduled", rescheduled: "📅 Meeting rescheduled", cancelled: "📅 Meeting cancelled" } as const;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Thu 27 Nov 2026, 4:00 PM" of a local date + time. */
export function meetingWhen(date: string, time: string) {
  const d = new Date(`${date}T${time || "00:00"}:00`);
  if (isNaN(d.getTime())) return [date, time].filter(Boolean).join(" ");
  const h = d.getHours(), m = d.getMinutes();
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}
