// Pure helpers of document requests to a student's guardians, ported from the teacher app:
//   - modules/classes/models/classes_models.dart DocumentRequest / StudentDocument (the exact Firestore shape),
//   - modules/classes/screens/documents_screen.dart (+ the Request Document sheet: documents, due date, priority, note),
//   - modules/classes/repositories/documents_repository.dart (received = status "received" + a `cl_documents` entry;
//     cancel = delete).
// `cl_doc_requests` / `cl_documents` are teacher-private (rules: `cl_*` with teacherId == staffId). The server
// (functions/classShare.js) copies every request to `par_doc_requests/{id}` for the student's guardians and notifies
// them (unless `notify` is off). A guardian uploads photos / a PDF (Storage `schools/{sid}/doc-requests/{id}/…`) and
// writes `par_doc_submissions/{id}`; the server checks it and sets `submission` + status "submitted" on the request.
// The teacher then marks it received or asks again (status "reupload" + `reuploadNote`), which the guardians are told.

export type DocFile = { name: string; url: string; path?: string; type?: string; size?: number };
export type DocRequest = {
  id: string; studentId: string; doc: string; due: string; priority?: string; note?: string; notify?: boolean; status?: string; createdAt?: string;
  teacherId?: string; receivedAt?: string; ord?: number;
  /** the guardian's upload, copied here by the server */
  submission?: { files?: DocFile[]; note?: string; submittedAt?: string; uid?: string } | null; submittedAt?: string;
  /** asking again: why, and when (each ask-again notifies the guardians once) */
  reuploadNote?: string; askedAgainAt?: string;
};
export type StudentDocument = { id: string; studentId: string; group?: string; title?: string; meta?: string; tag?: string; teacherId?: string; files?: DocFile[] };

export const DOC_OPTIONS: [string, string][] = [
  ["Aadhaar Card Copy", "Front & back colour scan"],
  ["Birth Certificate", "Self-attested copy"],
  ["Medical Fitness Certificate", "Issued within the last 6 months"],
  ["Previous Marksheet", "Last term report card"],
  ["Transfer Certificate", "From the previous school"],
];
export const OTHER = "Other";
export const PRIORITIES = ["Normal", "Urgent"] as const;
export const NOTE_MAX = 300;
export const TITLE_MAX = 80;
export const KYC_GROUP = "KYC & Board Records";

export type DocState = "pending" | "overdue" | "submitted" | "reupload" | "received";
/** received, uploaded by the guardian (to check), asked again, overdue (waiting past its due day) or pending */
export function docState(r: Pick<DocRequest, "status" | "due">, today: string): DocState {
  const s = String(r.status ?? "pending").toLowerCase();
  if (s === "received" || s === "submitted" || s === "reupload") return s;
  return r.due && r.due < today ? "overdue" : "pending";
}
export const STATE_LABEL: Record<DocState, string> = { pending: "Pending", overdue: "Overdue", submitted: "Uploaded", reupload: "Asked again", received: "Received" };
/** the files the guardian uploaded (links with a https URL only) */
export const uploadedFiles = (r: Pick<DocRequest, "submission">): DocFile[] =>
  (r.submission?.files ?? []).filter((f) => f && typeof f.url === "string" && /^https:\/\//.test(f.url));

/** the teacher's own requests (client-side filter too) */
export const ownRequests = (rows: DocRequest[], staffId: string) => rows.filter((r) => r.teacherId === staffId);

/** open requests: uploads to check first, then by due day (oldest first); received ones newest first */
export function sortRequests(rows: DocRequest[]) {
  const toCheck = (r: DocRequest) => (r.status === "submitted" ? 0 : 1);
  const open = rows.filter((r) => r.status !== "received")
    .sort((a, b) => toCheck(a) - toCheck(b) || (a.due || "").localeCompare(b.due || "") || a.doc.localeCompare(b.doc));
  const done = rows.filter((r) => r.status === "received").sort((a, b) => (b.receivedAt || b.createdAt || "").localeCompare(a.receivedAt || a.createdAt || ""));
  return { open, done };
}

export function docSummary(rows: DocRequest[], today: string) {
  const states = rows.map((r) => docState(r, today));
  return {
    pending: states.filter((s) => s !== "received").length, overdue: states.filter((s) => s === "overdue").length, uploaded: states.filter((s) => s === "submitted").length,
    received: states.filter((s) => s === "received").length, urgent: rows.filter((r) => r.status !== "received" && r.priority === "Urgent").length,
  };
}

/** open requests per student */
export function openByStudent(rows: DocRequest[]) {
  const m = new Map<string, number>();
  rows.forEach((r) => { if (r.status !== "received") m.set(r.studentId, (m.get(r.studentId) ?? 0) + 1); });
  return m;
}

// ---- the request form -----------------------------------------------------------------------------------------------

export type RequestDraft = { studentId: string; doc: string; other: string; due: string; priority: string; note: string; notify: boolean };
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const emptyRequest = (studentId: string, today: string): RequestDraft => ({ studentId, doc: DOC_OPTIONS[0]![0], other: "", due: addDays(today, 7), priority: "Normal", note: "", notify: true });
export const titleOf = (d: Pick<RequestDraft, "doc" | "other">) => (d.doc === OTHER ? d.other.trim() : d.doc);

export type RequestErrors = Partial<Record<"studentId" | "other" | "due" | "note", string>>;
export function validateRequest(d: RequestDraft, today: string, open: DocRequest[] = []): RequestErrors {
  const e: RequestErrors = {};
  if (!d.studentId) e.studentId = "Pick a student";
  const title = titleOf(d);
  if (d.doc === OTHER && !title) e.other = "Name the document";
  else if (title.length > TITLE_MAX) e.other = `At most ${TITLE_MAX} characters`;
  else if (open.some((r) => r.studentId === d.studentId && r.status !== "received" && r.doc.toLowerCase() === title.toLowerCase())) e.other = "This document is already requested";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.due)) e.due = "Pick a due date";
  else if (d.due < today) e.due = "The due date is in the past";
  else if (d.due > addDays(today, 365)) e.due = "Pick a date within a year";
  if (d.note.trim().length > NOTE_MAX) e.note = `At most ${NOTE_MAX} characters`;
  return e;
}

/** the cl_doc_requests doc (DocumentRequest.toJson + PrivateAdapter stamp's teacherId + `ord`); `notify` decides the guardians' push */
export const requestDoc = (d: RequestDraft, staffId: string, now = new Date()) => ({
  studentId: d.studentId, doc: titleOf(d), due: d.due, priority: d.priority === "Urgent" ? "Urgent" : "Normal", note: d.note.trim(), notify: d.notify !== false,
  status: "pending", createdAt: now.toISOString(), teacherId: staffId, ord: now.getTime() * 1000,
});

/** documents_repository.dart markReceived: the request's new status and the vault entry the app adds */
export const receivedPatch = (now = new Date()) => ({ status: "received", receivedAt: now.toISOString() });
export const vaultDoc = (r: Pick<DocRequest, "studentId" | "doc" | "submission">, staffId: string, now = new Date()) => {
  const files = uploadedFiles(r);
  return {
    studentId: r.studentId, group: KYC_GROUP, title: r.doc, meta: files.length ? "Uploaded by the guardian" : "Received", tag: "RECEIVED", teacherId: staffId,
    ...(files.length ? { files } : {}), ord: now.getTime() * 1000,
  };
};

/** asking the guardians for the document again: the reason is shown to them in the parent app */
export const ASK_AGAIN_MAX = 300;
export function validateAskAgain(note: string) {
  const n = note.trim();
  if (!n) return "Say what needs to change";
  if (n.length > ASK_AGAIN_MAX) return `At most ${ASK_AGAIN_MAX} characters`;
  return "";
}
export const askAgainPatch = (note: string, now = new Date()) => ({ status: "reupload", reuploadNote: note.trim(), askedAgainAt: now.toISOString() });

/** "23 Nov 2026" */
export function dateLabel(iso: string) {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getFullYear()}`;
}
export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
