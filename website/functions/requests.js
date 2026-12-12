// Requests the principal decides in the admin Approvals inbox, read there straight from their own collections
// (DATA_CONTRACT section 20; no `approvals` mirror row):
//   exm_unlock_requests  a teacher asks to enter marks after the exam's last date for marks entry
//   gate_passes          a parent (for a child) or a staff member asks to leave the campus during school hours
// A new request goes to the admin bell; the decision goes back to the person who asked.
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");

const decided = (before, after) => !!after && before?.status !== after.status && ["Approved", "Rejected"].includes(after.status);
const note = (r) => (r.decisionNote ? ` · ${String(r.decisionNote).slice(0, 160)}` : "");
const when = (p) => `${p.date ?? ""}${p.time ? ` at ${p.time}` : ""}`.trim();

/** What the teacher is told when the unlock request is decided. */
function unlockDecision(before, after) {
  if (!decided(before, after)) return null;
  const paper = `${after.examTitle ? `${after.examTitle} · ` : ""}${after.subject ?? "Marks"}${after.classLabel ? ` (${after.classLabel})` : ""}`;
  return after.status === "Approved"
    ? { title: "Marks entry unlocked", body: `${paper}: you can enter marks${after.unlockUntil ? ` until ${String(after.unlockUntil).slice(0, 16).replace("T", " ")}` : ""}${note(after)}` }
    : { title: "Unlock request rejected", body: `${paper}${note(after)}` };
}

/** What the parent or the staff member is told when the gate pass is decided. */
function gatePassDecision(before, after) {
  if (!decided(before, after)) return null;
  return { title: `Gate pass ${after.status.toLowerCase()}`, body: `${after.name ?? "Gate pass"} · ${when(after)}${note(after)}` };
}

function requests({ db, notify, notifyAdmin, notifyStaffApp, shared }) {
  const S = (sid) => db.collection("schools").doc(sid);
  const staffName = async (sid, id) => { const s = id ? await S(sid).collection("staff").doc(String(id)).get() : null; return s?.exists ? s.get("name") : "A staff member"; };

  const onUnlockRequested = onDocumentCreated("schools/{sid}/exm_unlock_requests/{id}", async (e) => {
    const r = e.data?.data();
    if (!r || r.status !== "Pending") return;
    await notifyAdmin(e.params.sid, {
      category: "approvals", title: "Marks entry unlock request", href: "/approvals",
      body: `${await staffName(e.params.sid, r.staffId)} asks to enter marks for ${r.subject ?? "a paper"}${r.classLabel ? ` (${r.classLabel})` : ""}${r.examTitle ? `, ${r.examTitle}` : ""}: ${r.reason ?? ""}`.trim(),
    });
  });

  const onUnlockDecided = onDocumentUpdated("schools/{sid}/exm_unlock_requests/{id}", async (e) => {
    const message = unlockDecision(e.data.before.data(), e.data.after.data());
    if (!message) return;
    await notify(e.params.sid, [e.data.after.get("staffId")], { type: "exam", category: "Academic", tag: "Marks Unlock", ...message, route: "/marks" });
  });

  const onGatePassRequested = onDocumentCreated("schools/{sid}/gate_passes/{id}", async (e) => {
    const p = e.data?.data();
    if (!p || p.status !== "Pending") return;
    const who = p.kind === "staff" ? await staffName(e.params.sid, p.staffId) : `${p.name ?? "A student"}${p.classLabel ? ` (${p.classLabel})` : ""}`;
    await notifyAdmin(e.params.sid, { category: "approvals", title: "Gate pass request", href: "/approvals", body: `${who} · ${when(p)}: ${p.reason ?? ""}`.trim() });
  });

  const onGatePassDecided = onDocumentUpdated("schools/{sid}/gate_passes/{id}", async (e) => {
    const sid = e.params.sid, id = e.params.id, after = e.data.after.data();
    const message = gatePassDecision(e.data.before.data(), after);
    if (!message) return;
    if (after.kind === "staff") {
      // office staff (Staff app) or a teacher (Teacher app): whichever this staff member signs in to
      await notifyStaffApp(sid, after.staffId, `gatepass:${id}:${after.status}`, { type: "gatepass", ...message, route: "/gate-pass" });
      await notify(sid, [after.staffId], { type: "gatepass", category: "Duties", tag: "Gate Pass", ...message, route: "/gate-pass" });
      return;
    }
    const student = after.studentId ? await S(sid).collection("students").doc(String(after.studentId)).get() : null;
    const uids = [...new Set([after.parentUid, ...((student?.exists && student.get("guardianUids")) || [])].filter(Boolean))];
    await shared.notifyParents(sid, uids.map((uid) => ({
      id: `gp_${id}_${after.status}_${uid}`, uid, studentId: after.studentId ?? "", type: "gatepass", ...message, route: "/more/gate-pass",
    })));
  });

  return { onUnlockRequested, onUnlockDecided, onGatePassRequested, onGatePassDecided };
}

module.exports = requests;
module.exports.unlockDecision = unlockDecision;
module.exports.gatePassDecision = gatePassDecision;
