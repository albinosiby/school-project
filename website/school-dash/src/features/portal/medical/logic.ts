// Pure helpers of the medical slip review queue, ported from the teacher app:
//   - store_adapters.dart `isMedicalLeave`, MedicalSlipsAdapter (the slip view of a parent's `student_leaves` request and
//     the decision it writes) and StudentLeavesAdapter (the "asked the parent to clarify" overlay `att_slip_state/{leaveId}`),
//   - modules/attendance/screens/medical_slips_screen.dart (totals, pending banner, Approve / Reject with a reason),
//   - modules/attendance/screens/leave_slip_screen.dart (Clarify: the question goes to the parent as the decision note).
// Rules: a teacher may change only status / decisionNote / decidedBy / decidedAt (+ updatedAt / updatedBy) of a request,
// only for a class they are class teacher of, status Pending / Approved / Rejected, note up to 2000 characters.

export type LeaveDoc = {
  id: string; studentId: string; classId: string; name?: string; roll?: number | string; from: string; to?: string; days?: number | string; reason?: string;
  type?: string; cat?: string; leaveType?: string; by?: string; parent?: string; status?: string; decisionNote?: string; decidedBy?: string; decidedAt?: string;
  appliedOn?: string; createdAt?: string; clinic?: string; deleted?: boolean;
  attachment?: unknown; attachments?: unknown; attachmentName?: string;
  /** set by the server (functions/leaveExcuse.js) once an approved leave's absences are marked Excused */
  excusedMarks?: number;
};
export type SlipState = { id: string; status?: string; teacherId?: string };
export type SlipStatus = "Pending" | "Clarify" | "Approved" | "Rejected";
export type SlipFile = { name: string; url?: string; path?: string; contentType?: string };
export type Slip = {
  id: string; studentId: string; classId: string; name: string; title: string; type: string; reason: string; clinic: string; from: string; to: string; days: number;
  file: SlipFile | null; uploader: string; uploadedAt: string; status: SlipStatus; note: string; decidedBy: string; decidedAt: string;
  /** register entries marked Excused for this approved leave; null until the server has done it (or when not approved) */
  excused: number | null; raw: LeaveDoc;
};

export const NOTE_MAX = 2000;

/** a parent's medical leave request: `cat: "medical"` or a "Medical Leave" type */
export const isMedicalLeave = (d: Pick<LeaveDoc, "cat" | "type">) => String(d.cat ?? "").toLowerCase() === "medical" || String(d.type ?? "").toLowerCase().includes("medical");

const dayNum = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / 86400000 : null; };
/** `days`, else from..to inclusive, else 1 (MedicalSlipsAdapter._days) */
export function slipDays(d: Pick<LeaveDoc, "days" | "from" | "to">) {
  const n = Number(d.days);
  if (d.days !== undefined && d.days !== null && d.days !== "" && Number.isFinite(n)) return Math.trunc(n);
  const f = dayNum(String(d.from ?? "")), t = dayNum(String(d.to || d.from || ""));
  return f === null || t === null ? 1 : t - f + 1;
}

const extType = (name: string) => /\.pdf$/i.test(name) ? "application/pdf" : /\.(png)$/i.test(name) ? "image/png" : /\.(jpe?g)$/i.test(name) ? "image/jpeg"
  : /\.(webp)$/i.test(name) ? "image/webp" : /\.(heic|heif)$/i.test(name) ? "image/heic" : "";
/** the slip's file: `attachment` — the parent app's upload {name, url, path, type, size} (Storage leave-slips/…), or a name —
 * else the first of `attachments`, else `attachmentName` (a name only, from app versions that did not upload the file) */
export function slipFile(d: Pick<LeaveDoc, "attachment" | "attachments" | "attachmentName">): SlipFile | null {
  const att = d.attachment ?? (Array.isArray(d.attachments) && d.attachments.length ? d.attachments[0] : null) ?? (d.attachmentName || null);
  if (!att) return null;
  if (typeof att === "string") return att.trim() ? (/^https:\/\//.test(att) ? { name: decodeURIComponent(att.split("?")[0]!.split("/").pop() || "Slip"), url: att, contentType: extType(att.split("?")[0]!) } : { name: att, contentType: extType(att) }) : null;
  if (typeof att === "object") {
    const o = att as Record<string, unknown>;
    const name = String(o.name ?? o.fileName ?? "Slip");
    const url = typeof o.url === "string" && /^https:\/\//.test(o.url) ? o.url : undefined;
    const path = typeof o.path === "string" && o.path ? o.path : undefined;
    return { name, url, ...(path ? { path } : {}), contentType: String(o.contentType ?? o.type ?? "") || extType(name) };
  }
  return null;
}
export const isImageFile = (f: SlipFile) => /^image\//.test(f.contentType ?? "");
export const isPdfFile = (f: SlipFile) => f.contentType === "application/pdf";

/** the slip view of a request; Pending with the teacher's own "Clarify" overlay reads as Clarify */
export function toSlip(d: LeaveDoc, overlay?: SlipState): Slip {
  const remote = String(d.status || "Pending");
  const status: SlipStatus = remote === "Approved" || remote === "Rejected" ? remote : overlay?.status === "Clarify" ? "Clarify" : "Pending";
  const reason = String(d.reason ?? "");
  return {
    id: d.id, studentId: d.studentId, classId: d.classId, name: String(d.name ?? ""), title: reason || String(d.type || "Medical Leave"), type: String(d.type || "Medical Leave"),
    reason, clinic: String(d.clinic ?? ""), from: String(d.from ?? ""), to: String(d.to || d.from || ""), days: slipDays(d), file: slipFile(d),
    uploader: String(d.parent || d.by || d.name || "Parent"), uploadedAt: String(d.appliedOn || d.createdAt || "").slice(0, 10), status,
    note: String(d.decisionNote ?? ""), decidedBy: String(d.decidedBy ?? ""), decidedAt: String(d.decidedAt ?? ""),
    excused: status === "Approved" && typeof d.excusedMarks === "number" && Number.isFinite(d.excusedMarks) ? d.excusedMarks : null, raw: d,
  };
}

/** the medical slips of the given classes (not deleted), with the overlay applied, latest start first */
export function medicalSlips(rows: LeaveDoc[], classIds: string[], overlays: SlipState[] = [], staffId = "") {
  const over = new Map(overlays.filter((o) => !staffId || o.teacherId === staffId).map((o) => [o.id, o]));
  return rows.filter((d) => d.deleted !== true && isMedicalLeave(d) && classIds.includes(d.classId))
    .map((d) => toSlip(d, over.get(d.id)))
    .sort((a, b) => b.from.localeCompare(a.from) || a.id.localeCompare(b.id));
}

export type Queue = "review" | "clarify" | "decided";
export const queueOf = (s: Pick<Slip, "status">): Queue => (s.status === "Pending" ? "review" : s.status === "Clarify" ? "clarify" : "decided");
/** review / clarify: oldest request first (first come, first served); decided: latest decision first */
export function queues(slips: Slip[]) {
  const by = (q: Queue) => slips.filter((s) => queueOf(s) === q);
  const oldest = (a: Slip, b: Slip) => (a.uploadedAt || a.from).localeCompare(b.uploadedAt || b.from) || a.id.localeCompare(b.id);
  return {
    review: by("review").sort(oldest), clarify: by("clarify").sort(oldest),
    decided: by("decided").sort((a, b) => (b.decidedAt || b.from).localeCompare(a.decidedAt || a.from)),
  };
}

/** medical_slips_screen.dart totals of one student: verified (approved) days, pending days, their sum */
export function studentTotals(slips: Slip[]) {
  const verified = slips.filter((s) => s.status === "Approved").reduce((a, s) => a + s.days, 0);
  const pending = slips.filter((s) => s.status === "Pending" || s.status === "Clarify").reduce((a, s) => a + s.days, 0);
  return { verified, pending, taken: verified + pending };
}

/** students with a medical slip still waiting for the teacher (Pending or Clarify) */
export const pendingStudents = (slips: Slip[]) => new Set(slips.filter((s) => s.status === "Pending" || s.status === "Clarify").map((s) => s.studentId));

export type Action = "approve" | "reject" | "clarify";
/** the reason is required to reject and to ask for clarification, optional to approve; at most 2000 characters */
export function actionNoteError(action: Action, note: string) {
  const n = note.trim();
  if (action === "reject" && !n) return "Give the reason for rejecting (the parent sees it)";
  if (action === "clarify" && !n) return "Write what the parent should clarify";
  if (n.length > NOTE_MAX) return `At most ${NOTE_MAX} characters`;
  return "";
}

/** the student_leaves patch (MedicalSlipsAdapter / StudentLeavesAdapter.write); the store adds updatedAt / updatedBy.
 * Clarify keeps the request Pending with the question as the decision note (no decidedBy / decidedAt). */
export function decisionPatch(action: Action, note: string, staffId: string, now = new Date().toISOString()) {
  if (action === "clarify") return { status: "Pending", decisionNote: note.trim() };
  return { status: action === "approve" ? "Approved" : "Rejected", decisionNote: note.trim(), decidedBy: staffId, decidedAt: now };
}
/** the private overlay write: set when asking to clarify, and updated when a clarified slip is then decided */
export function overlayDoc(action: Action, staffId: string, existing?: SlipState) {
  if (action !== "clarify" && existing?.status !== "Clarify") return null;
  return { status: action === "clarify" ? "Clarify" : action === "approve" ? "Approved" : "Rejected", teacherId: staffId };
}

/** what approving did to the registers (functions/leaveExcuse.js): Absent marks on the leave's dates become Excused */
export function excusedLabel(s: Pick<Slip, "status" | "excused">) {
  if (s.status !== "Approved") return "";
  if (s.excused === null) return "Absences on these dates are being marked Excused";
  if (s.excused === 0) return "No absences were marked on these dates";
  return `${s.excused} absence ${s.excused === 1 ? "entry" : "entries"} marked Excused`;
}

export const STATUS_LABEL: Record<SlipStatus, string> = { Pending: "Pending review", Clarify: "Clarification asked", Approved: "Approved", Rejected: "Rejected" };

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "23 Nov" */
export const dayLabel = (iso: string) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso); return m ? `${Number(m[2])} ${MON[Number(m[1]) - 1]}` : iso; };
/** "23 Nov" or "23 – 25 Nov" or "30 Nov – 2 Dec" */
export function rangeLabel(from: string, to: string) {
  if (!to || to === from) return dayLabel(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8, 10))} – ${dayLabel(to)}` : `${dayLabel(from)} – ${dayLabel(to)}`;
}
