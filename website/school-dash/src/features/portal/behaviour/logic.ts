// Pure helpers of the teacher's behaviour log, ported from the teacher app:
//   - modules/classes/models/classes_models.dart (BehaviourLog, BehaviourBadge: the exact Firestore shape),
//   - modules/classes/screens/behaviour_screen.dart (tabs, search, sort, the weekly conduct pulse),
//   - modules/classes/screens/new_log_screen.dart (+ widgets/custom_badge_sheet.dart: the form and its validation),
//   - classes_seed.dart `cl_badges` + store_adapters.dart CatalogueAdapter (the built-in badges, merged with the teacher's own).
// `cl_behaviour` and `cl_badges` are teacher-private (rules: `cl_*` with teacherId == staffId). A log with `notify: true`
// is copied by the server (functions/classShare.js) to `par_behaviour/{logId}` for the student's guardians, who get a
// notification; switching it off or deleting the log removes that copy. Evidence is uploaded to
// `schools/{sid}/behaviour/{staffId}/{logId}/…` (staff read it; guardians only while the log is shared).

export type Kind = "praise" | "flag" | "note";
export type BehaviourLog = {
  id: string; studentId: string; classId: string; kind: Kind | string; badge: string; context?: string; note?: string; merits?: number;
  teacher?: string; at: string; status?: string; teacherId?: string; notify?: boolean; dossier?: boolean; nominated?: boolean;
  /** stamped by the server once the log reached the parent app: how many guardian logins it was sent to */
  deliveredTo?: number; deliveredAt?: string;
  /** the evidence file name (the app keeps a name only); the web also stores where it uploaded it */
  attachment?: string | null; attachmentUrl?: string; attachmentPath?: string; attachmentType?: string; ord?: number;
};
export type Badge = { id: string; name: string; kind: Kind | string; category?: string; icon?: string; theme?: string; merits?: number; custom?: boolean; teacherId?: string; ord?: number };
export type Student = { id: string; name: string; roll?: number | string; classId?: string; grade?: string; section?: string; streamId?: string; guardian?: string };

export const KINDS: { id: Kind; label: string }[] = [
  { id: "praise", label: "Praise & merits" }, { id: "flag", label: "Guidance flag" }, { id: "note", label: "Pastoral note" },
];
export const KIND_LABEL: Record<string, string> = { praise: "Praise", flag: "Guidance flag", note: "Pastoral note" };
export const MERIT_QUICK = [5, 10, 15, 25];
export const BADGE_MERITS = [2, 5, 10, 15];
export const PRAISE_CATEGORIES = ["Academic Excellence", "Leadership & Values", "Diligent Effort", "Helping Hand"];
export const BADGE_ICONS = ["trophy", "sparkle", "idea", "empathy", "rocket", "crown", "scholar", "teamwork"] as const;
export const BADGE_THEMES = ["Classic Academic Blue", "Emerald Growth", "Sunrise Amber", "Royal Violet"] as const;
export const NOTE_MAX = 500;
export const BADGE_NAME_MAX = 30;
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_ACCEPT = "image/png,image/jpeg,application/pdf";

/** the built-in catalogue every school starts with (classesSeed['cl_badges']) */
export const DEFAULT_BADGES: Badge[] = [
  { id: "b1", name: "Academic Leadership", kind: "praise", category: "Leadership & Values", icon: "crown", theme: "Classic Academic Blue", merits: 10 },
  { id: "b2", name: "Peer Tutoring", kind: "praise", category: "Helping Hand", icon: "teamwork", theme: "Emerald Growth", merits: 5 },
  { id: "b3", name: "Creative Problem Solver", kind: "praise", category: "Academic Excellence", icon: "idea", theme: "Sunrise Amber", merits: 10 },
  { id: "b4", name: "Consistent Diligence", kind: "praise", category: "Diligent Effort", icon: "scholar", theme: "Royal Violet", merits: 5 },
  { id: "b5", name: "Punctuality Star", kind: "praise", category: "Diligent Effort", icon: "sparkle", theme: "Classic Academic Blue", merits: 5 },
  { id: "b6", name: "Homework Discrepancy", kind: "flag", category: "Guidance", icon: "idea", theme: "Sunrise Amber", merits: 0 },
  { id: "b7", name: "Late Arrival", kind: "flag", category: "Guidance", icon: "rocket", theme: "Sunrise Amber", merits: 0 },
  { id: "b8", name: "Classroom Disruption", kind: "flag", category: "Guidance", icon: "empathy", theme: "Sunrise Amber", merits: 0 },
  { id: "b9", name: "Medical Consideration", kind: "note", category: "Pastoral", icon: "empathy", theme: "Classic Academic Blue", merits: 0 },
  { id: "b10", name: "Parent Conversation", kind: "note", category: "Pastoral", icon: "teamwork", theme: "Classic Academic Blue", merits: 0 },
];

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const ordOf = (r: { ord?: unknown }) => num(r.ord);

/** CatalogueAdapter.build: the built-in badges not overridden by the teacher, then the teacher's own (by `ord`, newest first; appended rows carry a negative ord) */
export function badgeCatalogue(own: Badge[], staffId: string): Badge[] {
  const mine = own.filter((b) => b.teacherId === staffId);
  const ids = new Set(mine.map((b) => b.id));
  const sorted = mine.map((b, i) => ({ b, i })).sort((x, y) => ordOf(y.b) - ordOf(x.b) || x.i - y.i).map((x) => x.b);
  return [...DEFAULT_BADGES.filter((b) => !ids.has(b.id)), ...sorted];
}
export const badgesOfKind = (badges: Badge[], kind: string) => badges.filter((b) => (b.kind || "praise") === kind);

/** the teacher's own logs (client-side filter too, the store may ignore the query) */
export const ownLogs = (rows: BehaviourLog[], staffId: string) => rows.filter((l) => l.teacherId === staffId);

const time = (iso: string) => { const t = Date.parse(iso); return Number.isNaN(t) ? 0 : t; };

/** behaviour_screen.dart's Weekly Conduct Pulse: praise / flags of the last 7 days and the share of records that are not flags */
export function conductPulse(logs: BehaviourLog[], now = new Date()) {
  const weekAgo = now.getTime() - 7 * 86400000;
  const praise = logs.filter((l) => l.kind === "praise").length;
  const flags = logs.filter((l) => l.kind === "flag").length;
  return {
    all: logs.length, praise, flags, notes: logs.filter((l) => l.kind === "note").length,
    praiseWeek: logs.filter((l) => l.kind === "praise" && time(l.at) > weekAgo).length,
    flagsWeek: logs.filter((l) => l.kind === "flag" && time(l.at) > weekAgo).length,
    sentiment: logs.length ? Math.round(((logs.length - flags) * 100) / logs.length) : 100,
    merits: logs.filter((l) => l.kind === "praise").reduce((a, l) => a + num(l.merits), 0),
  };
}

/** "#02", "Unassigned" (student_metrics.dart rollTag) */
export const rollTag = (roll: unknown) => { const n = Number(roll); return !n || n <= 0 ? "Unassigned" : `#${String(n).padStart(2, "0")}`; };

export type Tab = "all" | Kind;
/** the timeline: one class (and optionally one student), a tab, a search over student, roll, badge, context and note; newest or oldest first */
export function timeline(logs: BehaviourLog[], opts: { classId?: string; studentId?: string; tab?: Tab; q?: string; newest?: boolean }, studentOf: (id: string) => Student | undefined) {
  const q = (opts.q ?? "").trim().toLowerCase();
  return logs
    .filter((l) => (!opts.classId || l.classId === opts.classId) && (!opts.studentId || l.studentId === opts.studentId))
    .filter((l) => !opts.tab || opts.tab === "all" || l.kind === opts.tab)
    .filter((l) => {
      if (!q) return true;
      const s = studentOf(l.studentId);
      return [s?.name, l.badge, l.context, l.note, s ? rollTag(s.roll) : ""].join(" ").toLowerCase().includes(q);
    })
    .sort((a, b) => (opts.newest === false ? time(a.at) - time(b.at) : time(b.at) - time(a.at)));
}

/** praise merits a student earned from the teacher's logs */
export const meritsOf = (logs: BehaviourLog[], studentId: string) => logs.filter((l) => l.studentId === studentId && l.kind === "praise").reduce((a, l) => a + num(l.merits), 0);

/** "just now", "5m ago", "3h ago", "2d ago", else "23 Nov" */
export function agoLabel(iso: string, now = new Date()) {
  const t = time(iso);
  if (!t) return "";
  const m = Math.floor((now.getTime() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ago`;
  if (m < 7 * 24 * 60) return `${Math.floor(m / 1440)}d ago`;
  const d = new Date(t);
  return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
}

// ---- the New Log form -----------------------------------------------------------------------------------------------

export type LogDraft = {
  studentId: string; kind: Kind; badge: string; context: string; note: string; merits: number; customMerits: string; custom: boolean;
  notify: boolean; dossier: boolean; nominated: boolean;
};
export const emptyDraft = (studentId = ""): LogDraft => ({
  studentId, kind: "praise", badge: "", context: "", note: "", merits: 5, customMerits: "20", custom: false, notify: false, dossier: true, nominated: false,
});

/** merits awarded: praise only (a quick value or a custom whole number), else 0; null when the custom value is not valid */
export function meritsAwarded(d: Pick<LogDraft, "kind" | "custom" | "customMerits" | "merits">): number | null {
  if (d.kind !== "praise") return 0;
  if (!d.custom) return d.merits;
  const raw = d.customMerits.trim();
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 0 && n <= 1000 ? n : null;
}

/** new_log_screen.dart _publish validation, in the same order (first error wins) */
export function validateLog(d: LogDraft): string {
  if (!d.studentId) return "Pick a student";
  if (!d.badge) return "Select a badge";
  if (!d.note.trim()) return "Add an observation note";
  if (d.note.length > NOTE_MAX) return `Note must be ${NOTE_MAX} characters or fewer`;
  if (meritsAwarded(d) === null) return "Enter valid merits";
  return "";
}

/** picking a badge: praise takes its default merits (a quick value when it is one, else as a custom value) */
export function withBadge(d: LogDraft, badge: Badge): LogDraft {
  if (d.kind !== "praise") return { ...d, badge: badge.name };
  const m = num(badge.merits);
  return MERIT_QUICK.includes(m) ? { ...d, badge: badge.name, merits: m, custom: false } : { ...d, badge: badge.name, custom: true, customMerits: String(m) };
}

export type Evidence = { name: string; url?: string; path?: string; contentType?: string };

/** the cl_behaviour doc the teacher app writes (BehaviourLog.toJson + extras + PrivateAdapter stamp's teacherId + `ord`) */
export function logDoc(d: LogDraft, ctx: { staffId: string; teacher: string; classId: string; now?: Date; evidence?: Evidence | null }) {
  const now = ctx.now ?? new Date();
  const ev = ctx.evidence ?? null;
  return {
    studentId: d.studentId, classId: ctx.classId, kind: d.kind, badge: d.badge, context: d.context.trim() || "General", note: d.note.trim(),
    merits: meritsAwarded(d) ?? 0, teacher: ctx.teacher || "Teacher", at: now.toISOString(),
    status: statusFor(d.notify, d.dossier),
    notify: d.notify, dossier: d.dossier, nominated: d.nominated, attachment: ev?.name ?? null,
    ...(ev?.url ? { attachmentUrl: ev.url } : {}), ...(ev?.path ? { attachmentPath: ev.path } : {}), ...(ev?.contentType ? { attachmentType: ev.contentType } : {}),
    teacherId: ctx.staffId, ord: now.getTime() * 1000,
  };
}

/** the log's status after the "Notify parent" switch changed (BehaviourLog.status in the app) */
export const statusFor = (notify: boolean, dossier?: boolean) => (notify ? "Parent notified" : dossier !== false ? "Logged to Dossier" : "Logged");

/** what the teacher sees about the parents' copy of a log */
export function shareLabel(l: Pick<BehaviourLog, "notify" | "deliveredTo">) {
  if (l.notify !== true) return "Not shared with parents";
  if (typeof l.deliveredTo !== "number") return "Sending to the parent app…";
  return l.deliveredTo > 0 ? `Sent to ${l.deliveredTo} parent ${l.deliveredTo === 1 ? "login" : "logins"}` : "Shared · no parent login yet";
}

/** Storage-safe file name ("My photo (1).jpg" -> "My_photo__1_.jpg"), at most 80 characters */
export const safeFileName = (name: string) => (name.split(/[\\/]/).pop() || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(-80);
/** where a log's evidence goes: the teacher's own behaviour folder, one folder per log (storage.rules) */
export const evidencePath = (sid: string, staffId: string, logId: string, name: string, now = Date.now()) =>
  `schools/${sid}/behaviour/${staffId}/${logId}/${now}_${safeFileName(name)}`;

/** evidence check: PNG, JPG or PDF up to 10 MB (the app's hint) */
export function evidenceError(f: { name: string; type?: string; size: number }) {
  const type = f.type || (/\.pdf$/i.test(f.name) ? "application/pdf" : /\.png$/i.test(f.name) ? "image/png" : /\.jpe?g$/i.test(f.name) ? "image/jpeg" : "");
  if (!["image/png", "image/jpeg", "application/pdf"].includes(type)) return "Attach a PNG, JPG or PDF";
  if (f.size > EVIDENCE_MAX_BYTES) return "The file is over 10 MB";
  if (f.size <= 0) return "The file is empty";
  return "";
}

// ---- custom badge ---------------------------------------------------------------------------------------------------

export type BadgeDraft = { name: string; category: string; icon: string; theme: string; merits: number };
export const emptyBadge = (): BadgeDraft => ({ name: "", category: PRAISE_CATEGORIES[0]!, icon: "trophy", theme: BADGE_THEMES[0], merits: 5 });
export function validateBadge(b: BadgeDraft, existing: Badge[]) {
  const n = b.name.trim();
  if (!n) return "Enter a badge name";
  if (n.length > BADGE_NAME_MAX) return `At most ${BADGE_NAME_MAX} characters`;
  if (existing.some((x) => x.name.trim().toLowerCase() === n.toLowerCase())) return "A badge with this name exists";
  return "";
}
/** the cl_badges doc (BehaviourBadge.toJson, custom: true; appended to the catalogue: negative ord) */
export const badgeDoc = (b: BadgeDraft, staffId: string, now = new Date()) => ({
  name: b.name.trim(), kind: "praise", category: b.category, icon: b.icon, theme: b.theme, merits: b.merits, custom: true, teacherId: staffId, ord: -now.getTime() * 1000,
});

export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
