// Class records a teacher shares with a student's guardians (DATA_CONTRACT section 13.12).
//
// Behaviour logs: cl_behaviour/{logId} is teacher-private. A log with `notify: true` is copied to
// par_behaviour/{logId} (readable by the student's guardians) and the guardians get one push. Switching `notify` off or
// deleting the log removes the copy. Evidence lives in Storage at schools/{sid}/behaviour/{staffId}/{logId}/{file};
// only such a path is passed on to parents (the storage rules let guardians read it while the copy exists).
//
// Document requests: cl_doc_requests/{requestId} is teacher-private. Every request is copied to
// par_doc_requests/{requestId}; the guardians are told when it is new (unless `notify: false`), when the teacher asks
// for it again (status "reupload") and when it is received. The parent uploads the files to Storage at
// schools/{sid}/doc-requests/{requestId}/{file} and writes par_doc_submissions/{requestId}; the server checks it and
// copies it onto the request (`submission`, status "submitted"), which refreshes the parents' copy and tells the
// teacher. Parents never write teacher-private docs.
//
// Loop safety: the teacher docs are written back only with fields that do not change the parents' copy
// (deliveredTo / deliveredAt) or, for a hand-in, only when the files changed; par_* copies trigger nothing.
const { FieldValue } = require("firebase-admin/firestore");
const { logger } = require("firebase-functions/v2");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");

const KINDS = new Set(["praise", "flag", "note"]);
const DOC_STATES = new Set(["pending", "submitted", "received", "reupload"]);
const EVIDENCE_TYPES = /^(image\/(jpeg|png)|application\/pdf)$/;
const DOC_TYPES = /^(image\/(jpeg|png|heic|heif|webp)|application\/pdf)$/;
const MAX_DOC_FILES = 5;

const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
const isoTime = (v) => (/^\d{4}-\d{2}-\d{2}T/.test(String(v ?? "")) ? String(v) : "");
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/** JSON with sorted keys (Firestore does not keep the key order of a stored map) */
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
/** students.classId, else cls_{grade}{SECTION} */
const studentClass = (s) => (s?.classId ? String(s.classId) : s?.grade && s?.section ? `cls_${s.grade}${String(s.section).toUpperCase()}` : "");
const fmtDay = (iso) => {
  const t = Date.parse(`${isoDay(iso)}T00:00:00Z`);
  return Number.isNaN(t) ? "" : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
};

// ---------------------------------------------------------------------------
// Behaviour
// ---------------------------------------------------------------------------

/** A log the teacher shares with the parents: not deleted, `notify` on, for a student, by a teacher. */
function behaviourShared(l) {
  return !!l && l.deleted !== true && l.notify === true && typeof l.studentId === "string" && !!l.studentId && typeof l.teacherId === "string" && !!l.teacherId;
}

/** The evidence parents may open: only a file in the log's own folder of the teacher's behaviour evidence. */
function evidenceOf(l, sid, logId) {
  const path = l?.attachmentPath, url = l?.attachmentUrl;
  const prefix = `schools/${sid}/behaviour/${l?.teacherId}/${logId}/`;
  if (typeof path !== "string" || !path.startsWith(prefix) || !path.slice(prefix.length) || path.slice(prefix.length).includes("/")) return null;
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  const type = String(l.attachmentType ?? "");
  return { name: str(l.attachment, 120) || path.slice(prefix.length), url, path, type: EVIDENCE_TYPES.test(type) ? type : "" };
}

/** par_behaviour/{logId}: what the guardians see (no dossier / internal fields). */
function behaviourMirror(l, sid, logId) {
  const kind = KINDS.has(l.kind) ? l.kind : "note";
  return {
    logId, studentId: l.studentId, classId: String(l.classId ?? ""), teacherId: l.teacherId, teacher: str(l.teacher, 80),
    kind, badge: str(l.badge, 60), context: str(l.context, 120), note: text(l.note, 500),
    merits: kind === "praise" ? Math.max(0, Math.round(num(l.merits))) : 0, nominated: l.nominated === true,
    at: isoTime(l.at) || null, evidence: evidenceOf(l, sid, logId),
  };
}

/** The guardians' push for a newly shared log. */
function behaviourNotice(l, studentName) {
  const who = str(studentName, 60) || "your child";
  const badge = str(l.badge, 60);
  const kind = KINDS.has(l.kind) ? l.kind : "note";
  const teacher = str(l.teacher, 80);
  const title = kind === "praise" ? `Praise for ${who}${badge ? `: ${badge}` : ""}`
    : kind === "flag" ? `Teacher's note on ${who}${badge ? `: ${badge}` : ""}`
      : `${teacher || "The teacher"} wrote about ${who}`;
  const merits = kind === "praise" && num(l.merits) > 0 ? `+${Math.round(num(l.merits))} merits · ` : "";
  return { title: title.slice(0, 120), body: `${merits}${str(l.note, 200)}`.slice(0, 200) };
}

// ---------------------------------------------------------------------------
// Document requests
// ---------------------------------------------------------------------------

const docState = (r) => { const s = String(r?.status ?? "pending").toLowerCase(); return DOC_STATES.has(s) ? s : "pending"; };

/** Uploaded files kept from [files]: in the request's Storage folder (no sub folders), https URL, photo or PDF, at most 5. */
function docFiles(files, sid, requestId) {
  const prefix = `schools/${sid}/doc-requests/${requestId}/`;
  return (Array.isArray(files) ? files : [])
    .filter((f) => f && typeof f === "object" && typeof f.path === "string" && f.path.startsWith(prefix) && f.path.length > prefix.length
      && !f.path.slice(prefix.length).includes("/") && typeof f.url === "string" && /^https:\/\//.test(f.url) && DOC_TYPES.test(String(f.type ?? "")))
    .slice(0, MAX_DOC_FILES)
    .map((f) => ({ name: str(f.name, 120) || f.path.slice(prefix.length), url: f.url, path: f.path, type: f.type, size: num(f.size) }));
}

/**
 * The submission to store on cl_doc_requests for the parent's par_doc_submissions doc (null when invalid): the
 * request and student must match, files as docFiles, the note trimmed.
 */
function docSubmissionFrom(sub, { sid, requestId, studentId }) {
  if (!sub || sub.requestId !== requestId || sub.studentId !== studentId) return null;
  const files = docFiles(sub.files, sid, requestId);
  if (!files.length) return null;
  return { files, note: text(sub.note, 300), submittedAt: isoTime(sub.submittedAt) || new Date().toISOString(), uid: str(sub.uid, 128) };
}

const sameFiles = (a, b) => JSON.stringify((a ?? []).map((f) => f.path)) === JSON.stringify((b ?? []).map((f) => f.path));

/** par_doc_requests/{requestId}: the request as the guardians see it. */
function requestMirror(r, { sid, requestId, classId, teacher }) {
  const state = docState(r);
  const sub = r.submission && typeof r.submission === "object" ? r.submission : null;
  const files = sub ? docFiles(sub.files, sid, requestId) : [];
  return {
    requestId, studentId: r.studentId, classId, teacherId: r.teacherId, teacher: str(teacher, 80),
    doc: str(r.doc, 80) || "Document", due: isoDay(r.due) || null, priority: r.priority === "Urgent" ? "Urgent" : "Normal", note: text(r.note, 300),
    status: state, reuploadNote: state === "reupload" ? text(r.reuploadNote, 300) : "",
    submission: files.length ? { files, note: text(sub.note, 300), submittedAt: isoTime(sub.submittedAt) || null } : null,
    receivedAt: state === "received" ? isoTime(r.receivedAt) || null : null, createdAt: isoTime(r.createdAt) || null,
  };
}

/** What to tell the guardians about this change of a request (null = nothing). */
function requestChange(before, after) {
  if (!after) return null;
  const was = before ? docState(before) : null, now = docState(after);
  if (!before) return now === "pending" && after.notify !== false ? "requested" : null;
  if (now === "reupload" && (was !== "reupload" || String(before.askedAgainAt ?? "") !== String(after.askedAgainAt ?? ""))) return "reupload";
  if (now === "received" && was !== "received") return "received";
  return null;
}

function requestNotice(kind, r, studentName) {
  const who = str(studentName, 60) || "your child";
  const doc = str(r.doc, 80) || "a document";
  if (kind === "requested") {
    return { title: `Document needed: ${doc}`, body: [`For ${who}`, isoDay(r.due) ? `due ${fmtDay(r.due)}` : "", text(r.note, 120)].filter(Boolean).join(" · ") };
  }
  if (kind === "reupload") return { title: `Please upload ${doc} again`, body: text(r.reuploadNote, 160) || `The teacher could not accept the file sent for ${who}.` };
  return { title: `${doc} received`, body: `The school has ${who}'s ${doc}. Thank you.` };
}

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

module.exports = ({ db, notify, shared }) => {
  const S = (sid) => db.collection("schools").doc(sid);
  const nowIso = () => new Date().toISOString();
  const { notifyParents, guardiansOf, safe } = shared;
  const activeStudent = (s) => !!s && s.deleted !== true && (!s.status || /^active$/i.test(String(s.status)));

  async function studentDoc(sid, id) {
    if (!id) return null;
    const s = await S(sid).collection("students").doc(String(id)).get();
    return s.exists ? { id: s.id, ...s.data() } : null;
  }
  /** The teacher teaches this class: its class teacher, or a teaching assignment / period (teaching_access). */
  async function teaches(sid, classId, staffId) {
    if (!classId || !staffId) return false;
    const [cls, access] = await Promise.all([
      S(sid).collection("classes").doc(classId).get(),
      S(sid).collection("teaching_access").doc(`${classId}__${staffId}`).get(),
    ]);
    return (cls.exists && cls.get("classTeacherId") === staffId) || access.exists;
  }
  async function staffName(sid, staffId) {
    const s = await S(sid).collection("staff").doc(String(staffId)).get();
    return s.exists ? String(s.get("name") ?? "").trim() : "";
  }
  /** The student of a teacher's record when the teacher may share it with that student's guardians. */
  async function sharedStudent(sid, studentId, teacherId) {
    const student = await studentDoc(sid, studentId);
    if (!activeStudent(student)) return null;
    return (await teaches(sid, studentClass(student), teacherId)) ? student : null;
  }

  const onBehaviourForParents = onDocumentWritten("schools/{sid}/cl_behaviour/{id}", safe("onBehaviourForParents", async (e) => {
    const { sid, id } = e.params;
    const before = e.data?.before?.data(), after = e.data?.after?.data();
    const ref = S(sid).collection("par_behaviour").doc(id);
    if (!behaviourShared(after)) {
      if (behaviourShared(before) || !after) await ref.delete();
      return;
    }
    const mirror = behaviourMirror(after, sid, id);
    const wasShared = behaviourShared(before);
    if (wasShared && JSON.stringify(behaviourMirror(before, sid, id)) === JSON.stringify(mirror) && before.backfilledAt === after.backfilledAt) return;
    const student = await sharedStudent(sid, after.studentId, after.teacherId);
    if (!student) {
      logger.warn("behaviour log not shared: student not found or not in the teacher's classes", { sid, id, studentId: after.studentId });
      await ref.delete();
      return;
    }
    await ref.set({ ...mirror, classId: studentClass(student), updatedAt: nowIso() });
    if (wasShared) return;
    const { title, body } = behaviourNotice(after, student.name);
    const rows = guardiansOf([student]).map(({ uid }) => ({
      id: `bhv_${id}_${uid}`, uid, studentId: student.id, type: "behaviour", title, body, route: "/home/behaviour",
    }));
    if (rows.length) await notifyParents(sid, rows);
    // tells the teacher how many logins it reached; does not change the copy, so the re-run stops at the compare above
    await e.data.after.ref.set({ deliveredTo: rows.length, deliveredAt: nowIso() }, { merge: true });
  }));

  const onDocRequestForParents = onDocumentWritten("schools/{sid}/cl_doc_requests/{id}", safe("onDocRequestForParents", async (e) => {
    const { sid, id } = e.params;
    const before = e.data?.before?.data(), after = e.data?.after?.data();
    const ref = S(sid).collection("par_doc_requests").doc(id);
    if (!after || after.deleted === true) {
      // cancelled: the parents' copy and the parent's upload doc go (the files stay for the office)
      await Promise.all([ref.delete(), S(sid).collection("par_doc_submissions").doc(id).delete()]);
      return;
    }
    if (!after.studentId || !after.teacherId) return;
    const student = await sharedStudent(sid, after.studentId, after.teacherId);
    if (!student) {
      logger.warn("document request not shared: student not found or not in the teacher's classes", { sid, id, studentId: after.studentId });
      await ref.delete();
      return;
    }
    const teacher = str(after.teacher, 80) || (await staffName(sid, after.teacherId));
    const mirror = requestMirror(after, { sid, requestId: id, classId: studentClass(student), teacher });
    const cur = await ref.get();
    const { updatedAt: _ignored, ...existing } = cur.exists ? cur.data() : {};
    if (!cur.exists || stable(existing) !== stable(mirror)) await ref.set({ ...mirror, updatedAt: nowIso() });
    const change = requestChange(before, after);
    if (!change) return;
    const { title, body } = requestNotice(change, after, student.name);
    const stamp = change === "reupload" ? String(Date.parse(after.askedAgainAt ?? "") || 0) : "";
    const rows = guardiansOf([student]).map(({ uid }) => ({
      id: `doc_${change}_${id}${stamp ? `_${stamp}` : ""}_${uid}`, uid, studentId: student.id, type: "documents", title, body, route: "/more/documents",
    }));
    if (rows.length) await notifyParents(sid, rows);
  }));

  // The parent's upload (par_doc_submissions/{requestId}): checked and copied onto the teacher's request. Removing it
  // withdraws an upload the teacher has not accepted yet.
  const onDocSubmission = onDocumentWritten("schools/{sid}/par_doc_submissions/{id}", safe("onDocSubmission", async (e) => {
    const { sid, id } = e.params;
    const before = e.data?.before?.data(), after = e.data?.after?.data();
    const doc = after ?? before;
    if (!doc?.studentId || doc.requestId !== id) return;
    const reqRef = S(sid).collection("cl_doc_requests").doc(id);
    const req = (await reqRef.get()).data();
    if (!req || req.deleted === true || req.studentId !== doc.studentId) return;
    const state = docState(req);
    if (!after) {
      if (state === "submitted") await reqRef.update({ status: "pending", submission: FieldValue.delete(), updatedAt: nowIso(), updatedBy: "functions" });
      return;
    }
    if (state === "received") return;
    const student = await studentDoc(sid, doc.studentId);
    if (!student || !(Array.isArray(student.guardianUids) && student.guardianUids.includes(after.uid))) return;
    const sub = docSubmissionFrom(after, { sid, requestId: id, studentId: student.id });
    if (!sub) return;
    if (req.submission && sameFiles(req.submission.files, sub.files) && text(req.submission.note, 300) === sub.note) return;
    await reqRef.update({ status: "submitted", submission: sub, submittedAt: sub.submittedAt, updatedAt: nowIso(), updatedBy: "functions" });
    await notify(sid, [req.teacherId], {
      type: "documents", category: "Class", tag: "Document",
      title: `${student.name ?? "A student"}'s guardian ${req.submission ? "re-sent" : "sent"} ${str(req.doc, 80) || "a document"}`,
      body: `${sub.files.length} ${sub.files.length === 1 ? "file" : "files"}${sub.note ? ` · ${sub.note}` : ""}`.slice(0, 140),
      route: `/students/${student.id}/documents`,
    });
  }));

  return { onBehaviourForParents, onDocRequestForParents, onDocSubmission };
};

Object.assign(module.exports, {
  behaviourShared, behaviourMirror, behaviourNotice, evidenceOf, docState, docFiles, docSubmissionFrom, requestMirror, requestChange, requestNotice, studentClass, stable,
});
