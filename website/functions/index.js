// Push notifications for the teacher app (DATA_CONTRACT section 10); parent app functions live in parent.js (section 13).
// Firestore writes by the admin web trigger these functions; each one
//   1. adds a row to the teacher's in-app list (schools/{sid}/hm_notifications, teacherId = staff id), and
//   2. sends an FCM push to every device token at users/{uid}/fcm_tokens/{token} of that teacher.
// Tokens that FCM reports as dead are deleted.
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { setGlobalOptions, logger } = require("firebase-functions/v2");
const { onDocumentCreated, onDocumentDeleted, onDocumentUpdated, onDocumentWritten } = require("firebase-functions/v2/firestore");

initializeApp();
setGlobalOptions({ region: "asia-south1", maxInstances: 5 });
const db = getFirestore();
Object.assign(exports, require('./mobileSync').mobileSync(db));
const certificateManagement = require("./certificateManagement");
for (const name of ["manageCertificate", "downloadCertificate", "certificateFile", "verifyCertificate"]) exports[name] = certificateManagement[name];
// Revoke legacy bearer download tokens while retaining the archived signed file.
exports.onCertificateRevoked = onDocumentWritten({ document: "schools/{sid}/certificates/{id}", retry: true }, async (event) => {
  const before = event.data?.before?.data(), after = event.data?.after?.data();
  if (after?.status !== "Revoked" || before?.status === "Revoked" || typeof after.filePath !== "string" || !after.filePath.startsWith(`schools/${event.params.sid}/certificates/${event.params.id}/`)) return;
  const file = require("firebase-admin/storage").getStorage().bucket().file(after.filePath);
  if ((await file.exists())[0]) await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
});

const DEAD_TOKEN = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"]);
// the same audience test the teacher app uses for circulars
const STAFF_AUDIENCE = /staff|teacher|faculty|all school/i;
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const { clsLabel, labelToClassId } = require("./classIdentity");

/** users/{uid} of the school's teachers, optionally only these staff ids. */
async function teacherUsers(sid, staffIds) {
  const base = db.collection("users").where("schoolId", "==", sid).where("role", "==", "teacher");
  if (!staffIds) return (await base.get()).docs;
  const ids = [...new Set(staffIds.filter(Boolean))];
  const snaps = await Promise.all(chunk(ids, 30).map((c) => base.where("staffId", "in", c).get()));
  return snaps.flatMap((s) => s.docs);
}

// ---------------------------------------------------------------------------
// The teacher's notification settings (teacher app > Settings, stored in schools/{sid}/hm_settings):
//   classUpdates   "Class & Student Updates"   circulars, substitutions, leave, classes, exams, calendar
//   parentMessages "Parent & Direct Messages"  messages (parent app, later)
//   dnd + dndFrom/dndTo (India time)            quiet hours: no push for anything but urgent
//   parentMute                                  no parent messages on Saturday and Sunday
// Urgent broadcasts always push. Settings only decide the push; the in-app list always gets the row.
// ---------------------------------------------------------------------------

async function teacherPrefs(sid, staffId) {
  const s = await db.collection("schools").doc(sid).collection("hm_settings").where("teacherId", "==", staffId).limit(1).get();
  return s.empty ? {} : s.docs[0].data();
}

const minutes = (hhmm) => { const [h, m] = String(hhmm ?? "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };

/** Why this push should not be sent to a teacher with these settings (null = send). */
function pushBlocked(prefs, n, istDate = new Date(Date.now() + 5.5 * 3600e3)) {
  if (n.urgent) return null;
  if (n.type === "message") {
    if (prefs.parentMessages === false) return "parent messages off";
    const day = istDate.getUTCDay();
    if (prefs.parentMute === true && (day === 0 || day === 6)) return "weekend parent mute";
  } else if (prefs.classUpdates === false) return "class updates off";
  if (prefs.dnd === true) {
    const now = istDate.getUTCHours() * 60 + istDate.getUTCMinutes(), from = minutes(prefs.dndFrom ?? "18:00"), to = minutes(prefs.dndTo ?? "07:30");
    if (from <= to ? now >= from && now < to : now >= from || now < to) return "quiet hours";
  }
  return null;
}

/**
 * Notifies teachers. staffIds = null means every teacher of the school.
 * n = {type, category, tag, title, body, route, urgent?}
 */
async function notify(sid, staffIds, n, opts = {}) {
  const users = await teacherUsers(sid, staffIds);
  if (!users.length) { logger.info("no teacher accounts to notify", { sid, staffIds, type: n.type }); return; }
  const now = new Date();
  const batch = db.batch();
  for (const u of users) {
    batch.set(db.collection("schools").doc(sid).collection("hm_notifications").doc(), {
      teacherId: u.get("staffId"), type: n.type, category: n.category, tag: n.tag, title: n.title, body: n.body,
      route: n.route, read: false, at: now.toISOString(), ord: now.getTime() * 1000, updatedAt: now.toISOString(), source: "push",
    });
  }
  await batch.commit();

  const allowed = [];
  for (const u of users) {
    const why = pushBlocked(await teacherPrefs(sid, u.get("staffId")), n) || (opts.skipPush && await opts.skipPush(u) ? "reading this chat" : null);
    if (why) logger.info("push skipped", { sid, staffId: u.get("staffId"), type: n.type, why }); else allowed.push(u);
  }
  const tokens = (await Promise.all(allowed.map((u) => u.ref.collection("fcm_tokens").get())))
    .flatMap((s) => s.docs.map((d) => ({ token: d.id, ref: d.ref })));
  if (!tokens.length) { logger.info("teachers have no device tokens yet", { sid, type: n.type }); return; }
  for (const part of chunk(tokens, 500)) {
    const res = await getMessaging().sendEachForMulticast({
      tokens: part.map((t) => t.token),
      notification: { title: n.title, body: n.body },
      data: { route: n.route ?? "", type: n.type },
      // no tag: every notification stays in the tray (a shared tag would replace the previous one of that type)
      android: { priority: "high" },
      apns: { payload: { aps: { sound: "default" } } },
    });
    const dead = res.responses.map((r, i) => (!r.success && DEAD_TOKEN.has(r.error?.code) ? part[i].ref : null)).filter(Boolean);
    await Promise.all(dead.map((r) => r.delete()));
    logger.info("push sent", { sid, type: n.type, sent: res.successCount, failed: res.failureCount, removed: dead.length });
  }
}

// A circular / notice for staff is published (created as Published, or a draft/scheduled one goes live).
exports.onNoticePublished = onDocumentWritten({ document: "schools/{sid}/com_notices/{id}", retry: true, timeoutSeconds: 540, memory: "512MiB" }, async (e) => {
  const before = e.data?.before?.data(), after = e.data?.after?.data();
  if (!after || after.deleted || after.status !== "Published" || before?.status === "Published") return;
  const { appMessaging } = require("./appMessaging");
  const recipients = await appMessaging().broadcast(e.params.sid, `notice:${e.params.id}`, {
    type: "notice", title: after.urgent && !/^urgent\b/i.test(after.title || "") ? `Urgent: ${after.title}` : String(after.title || "School notice"),
    body: String(after.body || "").replace(/\s+/g, " ").slice(0, 240), route: "/notifications", urgent: after.urgent === true,
  }, after.audience || "", after.grades || [],
  { classIds: after.targetClassIds || [], studentIds: after.targetStudentIds || [], staffIds: after.targetStaffIds || [] });
  // Availability in the app feed is counted separately from FCM device acceptance.
  await e.data.after.ref.update({ recipients, delivered: recipients, deliveryStatus: "Queued", deliveryUpdatedAt: new Date().toISOString() });
});

// The admin assigns a substitute (new row, or the substitute changes).
exports.onSubstitutionAssigned = onDocumentWritten("schools/{sid}/ops_substitutions/{id}", async (e) => {
  const before = e.data?.before?.data(), after = e.data?.after?.data();
  if (!after?.substituteTeacherId || before?.substituteTeacherId === after.substituteTeacherId) return;
  await notify(e.params.sid, [after.substituteTeacherId], {
    type: "substitution", category: "Duties", tag: "Substitution",
    title: "Substitution assigned",
    body: `${clsLabel(after.classId)} · ${after.subject ?? ""} · ${after.day ?? ""} P${after.period ?? ""}${after.date ? ` on ${after.date}` : ""}`,
    route: "/timetable",
  });
});

/** Office staff (role staff, Edvio Staff app) with this staff id: one inbox row + push per decision (staffInbox.js). */
async function notifyStaffApp(sid, staffId, source, message) {
  if (!staffId || !message) return;
  const users = await db.collection("users").where("schoolId", "==", sid).where("staffId", "==", staffId).get();
  const office = users.docs.filter((u) => u.get("role") === "staff");
  const { appMessaging } = require("./appMessaging");
  for (const u of office) await appMessaging().direct(sid, u.id, source, message);
}
const staffInbox = require("./staffInbox");

// The admin approves or rejects a staff member's leave: the teacher (Teacher app) or office staff (Staff app).
exports.onStaffLeaveDecided = onDocumentUpdated("schools/{sid}/staff_leaves/{id}", async (e) => {
  const before = e.data.before.data(), after = e.data.after.data();
  if (before.status === after.status || !["Approved", "Rejected"].includes(after.status)) return;
  await notifyStaffApp(e.params.sid, after.staffId, `leave:${e.params.id}:${after.status}`, staffInbox.leaveDecision(before, after));
  await notify(e.params.sid, [after.staffId], {
    type: "leave", category: "Duties", tag: "Leave",
    title: `Leave ${after.status.toLowerCase()}`,
    body: `${after.type ?? "Leave"} · ${after.from}${after.to && after.to !== after.from ? ` to ${after.to}` : ""}${after.decisionNote ? ` · ${after.decisionNote}` : ""}`,
    route: "/leave-management",
  });
});

// The admin assigns a teacher to teach a subject in a class.
exports.onAssignmentCreated = onDocumentCreated("schools/{sid}/assignments/{id}", async (e) => {
  const a = e.data?.data();
  if (!a?.teacherId) return;
  await notify(e.params.sid, [a.teacherId], {
    type: "assignment", category: "Academic", tag: "Class Assigned",
    title: "New class assigned", body: `${a.subject ?? "Subject"} for ${clsLabel(a.classId)}`, route: "/classes",
  });
});

// The admin makes a teacher the class teacher of a class.
exports.onClassTeacherChanged = onDocumentUpdated("schools/{sid}/classes/{id}", async (e) => {
  const before = e.data.before.data(), after = e.data.after.data();
  if (!after.classTeacherId || before.classTeacherId === after.classTeacherId) return;
  await notify(e.params.sid, [after.classTeacherId], {
    type: "assignment", category: "Academic", tag: "Class Teacher",
    title: "You are now a class teacher", body: `Class ${after.grade}-${after.section}`, route: "/classes",
  });
});


// ---------------------------------------------------------------------------
// Exams: duty, marks window, results
// ---------------------------------------------------------------------------

/** Staff ids of the teachers who teach this paper's subject in its classes (from `assignments`). */
async function paperTeachers(sid, p) {
  const science = (x) => /physics|chemistry|biology/i.test(x) || (/science/i.test(x) && !/social|computer/i.test(x));
  const covers = (paper, a) => {
    const P = (paper ?? "").toLowerCase(), A = (a ?? "").toLowerCase();
    return !!P && !!A && (P === A || P.includes(A) || A.includes(P) || (science(P) && science(A)));
  };
  const classIds = p.classIds?.length ? p.classIds : null;
  const snap = await db.collection("schools").doc(sid).collection("assignments").get();
  return [...new Set(snap.docs.map((d) => d.data())
    .filter((a) => covers(p.subject, a.subject) && (classIds ? classIds.includes(a.classId) : String(a.classId ?? "").startsWith(`cls_${p.grade}`)))
    .map((a) => a.teacherId))];
}

/** The staff id of a paper's chief invigilator: invigilatorId, else a staff member with that exact name. */
async function invigilatorId(sid, p) {
  if (p.invigilatorId) return p.invigilatorId;
  if (!p.invigilator) return null;
  const s = await db.collection("schools").doc(sid).collection("staff").where("name", "==", p.invigilator).limit(1).get();
  return s.empty ? null : s.docs[0].id;
}

/** "HH:mm" + hours -> "HH:mm" */
const addHours = (hhmm, hours) => {
  const [h, m] = String(hhmm || "09:00").split(":").map(Number);
  const t = h * 60 + m + Math.round(Number(hours || 0) * 60);
  return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

/**
 * Keeps the paper's exm_duties rows in step (contract 12.3): a deleted paper removes its duties; a new date / time /
 * subject / venue is copied to every duty row (a duty's own hall and a venue the admin changed by hand are kept) and the
 * duty holders are told when the date or time moved.
 */
async function syncPaperDuties(sid, paperId, before, after) {
  if (after?.operationId && after.operationId !== before?.operationId) return;
  const snap = await db.collection("schools").doc(sid).collection("exm_duties").where("paperId", "==", paperId).get();
  if (snap.empty) return;
  if (!after) { await Promise.all(snap.docs.map((d) => d.ref.delete())); logger.info("duties removed with their paper", { sid, paperId, n: snap.size }); return; }
  const timing = ["date", "start", "duration"].some((k) => before[k] !== after[k]);
  const other = ["subject", "code", "grade", "venue"].some((k) => before[k] !== after[k]) || JSON.stringify(before.classIds ?? []) !== JSON.stringify(after.classIds ?? []);
  if (!timing && !other) return;
  const start = after.start ?? "09:00", end = addHours(start, after.duration ?? 2.5);
  const batch = db.batch();
  for (const d of snap.docs) {
    const v = d.data();
    batch.update(d.ref, {
      date: after.date, start, end, reportBy: addHours(start, -0.5), subject: after.subject, code: after.code, grade: after.grade,
      classIds: after.classIds ?? v.classIds ?? [], ...(v.venue === before.venue ? { venue: after.venue } : {}), updatedAt: new Date().toISOString(),
    });
  }
  await batch.commit();
  if (timing) {
    await notify(sid, [...new Set(snap.docs.map((d) => d.get("staffId")))], {
      type: "exam", category: "Duties", tag: "Exam Duty", title: "Exam duty rescheduled",
      body: `Grade ${after.grade} ${after.subject} moved to ${after.date} at ${start} (report by ${addHours(start, -0.5)})`, route: "/exam-duties",
    });
  }
}

exports.onExamPaperChanged = onDocumentWritten("schools/{sid}/exm_papers/{id}", async (e) => {
  const sid = e.params.sid, before = e.data?.before?.data() ?? {}, after = e.data?.after?.data();
  await syncPaperDuties(sid, e.params.id, before, after);
  if (!after) return;
  const when = `${after.date ?? ""}${after.start ? ` at ${after.start}` : ""}`;
  // exam duty: a (new) chief invigilator
  const inv = await invigilatorId(sid, after);
  const invBefore = e.data?.before?.exists ? await invigilatorId(sid, before) : null;
  if (inv && inv !== invBefore && !(after.operationId && after.operationId !== before.operationId)) {
    await notify(sid, [inv], {
      type: "exam", category: "Duties", tag: "Exam Duty", title: "Exam invigilation duty assigned",
      body: `Grade ${after.grade} ${after.subject} · ${when} · ${after.venue ?? ""}`.trim(), route: "/exam-duties",
    });
  }
  // marks window closed
  if (after.locked === true && before.locked !== true) {
    await notify(sid, await paperTeachers(sid, after), {
      type: "exam", category: "Academic", tag: "Marks Locked", title: "Marks entry closed",
      body: `Grade ${after.grade} ${after.subject}: the marks window is locked. Contact the exam cell for changes.`, route: "/marks",
    });
  }
  // results published for one or more classes ("10-B")
  const newly = (after.published ?? []).filter((c) => !(before.published ?? []).includes(c));
  if (newly.length) {
    const classIds = newly.map(labelToClassId);
    await notify(sid, await paperTeachers(sid, { ...after, classIds }), {
      type: "exam", category: "Academic", tag: "Results", title: "Results published",
      body: `${after.subject} results for ${newly.join(", ")} are now visible to parents.`, route: "/marks",
    });
  }
});

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

// A calendar event is published with "notify in app" on (new, or a draft that gets published).
exports.onCalendarEventPublished = onDocumentWritten({ document: "schools/{sid}/calendar_events/{id}", retry: true, timeoutSeconds: 540, memory: "512MiB" }, async (e) => {
  const before = e.data?.before?.data(), after = e.data?.after?.data();
  if (!after || after.deleted || after.status !== "published" || after.notifyApp === false || before?.status === "published") return;
  await require("./appMessaging").appMessaging().broadcast(e.params.sid, `event:${e.params.id}`, {
    type: "event", title: `New event: ${after.title}`,
    body: `${after.start}${after.end && after.end !== after.start ? ` to ${after.end}` : ""}${after.startTime ? ` · ${after.startTime}` : ""}${after.venue ? ` · ${after.venue}` : ""}`.slice(0, 240), route: "/notifications", urgent: false,
  }, "All School", after.grades || []);
});

// ---------------------------------------------------------------------------
// Teacher actions the admin should know about: in the admin web's notification bell (schools/{sid}/notifications)
// ---------------------------------------------------------------------------

/** "YYYY-MM-DDTHH:mm:ss" in India time, the format the admin web stores (nowLocal). */
const istNow = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 19);

async function notifyAdmin(sid, n) {
  await db.collection("schools").doc(sid).collection("notifications").add({ ...n, createdAt: istNow(), read: false, source: "teacher", _o: Date.now() });
}

async function staffName(sid, staffId) {
  const s = staffId ? await db.collection("schools").doc(sid).collection("staff").doc(staffId).get() : null;
  return s?.exists ? s.get("name") : "A teacher";
}

exports.onStaffLeaveRequested = onDocumentCreated("schools/{sid}/staff_leaves/{id}", async (e) => {
  const l = e.data?.data();
  if (!l || l.status !== "Pending") return;
  const range = l.to && l.to !== l.from ? `${l.from} to ${l.to}` : l.from;
  await notifyAdmin(e.params.sid, {
    category: "approvals", title: "Leave request", href: "/approvals",
    body: `${await staffName(e.params.sid, l.staffId)} applied for ${l.type ?? "leave"} (${l.days ?? "?"} day${l.days === 1 ? "" : "s"}, ${range}): ${l.reason ?? ""}`.trim(),
  });
});

// Lesson plan review (DATA_CONTRACT section 5, ls_plans.review): the teacher sends a plan -> the admin hears about it;
// the admin approves or asks for changes -> the teacher hears about it.
exports.onLessonPlanReview = onDocumentWritten("schools/{sid}/ls_plans/{id}", async (e) => {
  const before = e.data?.before?.data(), after = e.data?.after?.data();
  const was = before?.review?.state ?? "none", now = after?.review?.state ?? "none";
  if (!after || was === now) return;
  const sid = e.params.sid, what = `“${after.title ?? "Lesson plan"}” (${after.cls ?? ""} ${after.subject ?? ""})`.replace(/\s+\)/, ")");
  if (now === "submitted") {
    const who = await staffName(sid, after.teacherId);
    await notifyAdmin(sid, {
      category: "approvals", title: "Lesson plan to review", href: `/lesson-plans?id=${e.params.id}`,
      body: `${who} sent ${what} for review: ${after.sessionCount ?? 0} sessions.`,
    });
    // the principal / vice principal, and the HODs of the teacher's department, on their teacher-app accounts
    const staff = db.collection("schools").doc(sid).collection("staff");
    const [mine, heads] = await Promise.all([
      after.teacherId ? staff.doc(after.teacherId).get() : null,
      staff.where("staffRole", "in", ["principal", "vice_principal", "hod"]).get(),
    ]);
    const dept = String(mine?.get("department") ?? "");
    const reviewers = heads.docs
      .filter((d) => d.id !== after.teacherId && (d.get("staffRole") !== "hod" || !dept || String(d.get("department") ?? "") === dept))
      .map((d) => d.id);
    if (reviewers.length) {
      await notify(sid, reviewers, {
        type: "lesson", category: "Academic", tag: "Lesson Plan", title: "Lesson plan to review",
        body: `${who} sent ${what}. Review it in the staff portal → Lesson plan reviews.`, route: "/notifications",
      });
    }
  } else if ((now === "approved" || now === "changes") && after.teacherId) {
    const note = String(after.review?.note ?? "").trim();
    await notify(sid, [after.teacherId], {
      type: "lesson", category: "Academic", tag: "Lesson Plan",
      title: now === "approved" ? `Lesson plan approved: ${after.title ?? ""}` : `Changes asked: ${after.title ?? ""}`,
      body: note || (now === "approved" ? "Your plan was approved." : "Open the plan to see what to change."), route: `/lesson-plans/${e.params.id}`,
    });
  }
});

exports.onLiveClassScheduled = onDocumentCreated("schools/{sid}/live_classes/{id}", async (e) => {
  const c = e.data?.data();
  if (!c) return;
  await notifyAdmin(e.params.sid, {
    category: "ops", title: "Live class scheduled", href: "/live-classes",
    body: `${await staffName(e.params.sid, c.teacherId)} scheduled “${c.title}” for ${clsLabel(c.classId)} on ${c.date} at ${c.time} (${c.medium ?? "online"}).`,
  });
});

// ---------------------------------------------------------------------------
// Staff check-in regularization and exam duties (DATA_CONTRACT section 12)
// ---------------------------------------------------------------------------

/** "14:05" -> "02:05 PM" */
const t12 = (t) => {
  const [h, m] = String(t ?? "").split(":").map(Number);
  return Number.isFinite(h) ? `${String(h % 12 || 12).padStart(2, "0")}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}` : "";
};

// A teacher asks to regularize a missed / wrong punch: admin bell.
exports.onRegularizationRequested = onDocumentCreated("schools/{sid}/staff_regularizations/{id}", async (e) => {
  const r = e.data?.data();
  if (!r || r.status !== "Pending") return;
  await notifyAdmin(e.params.sid, {
    category: "approvals", title: "Attendance regularization", href: "/staff?tab=checkins",
    body: `${await staffName(e.params.sid, r.staffId)} asked to regularize ${r.type ?? "a punch"} on ${r.date}${r.time ? ` (${t12(r.time)})` : ""}: ${r.reason ?? ""}`.trim(),
  });
});

// The admin approves or rejects a regularization: push to the teacher.
exports.onRegularizationDecided = onDocumentUpdated("schools/{sid}/staff_regularizations/{id}", async (e) => {
  const before = e.data.before.data(), after = e.data.after.data();
  if (before.status === after.status || !["Approved", "Rejected"].includes(after.status)) return;
  await notifyStaffApp(e.params.sid, after.staffId, `reg:${e.params.id}:${after.status}`, staffInbox.regularizationDecision(before, after));
  await notify(e.params.sid, [after.staffId], {
    type: "attendance", category: "Duties", tag: "Attendance",
    title: `Regularization ${after.status.toLowerCase()}`,
    body: `${after.type ?? "Punch"} on ${after.date}${after.time ? ` at ${t12(after.time)}` : ""}${after.decisionNote ? ` · ${after.decisionNote}` : ""}`,
    route: "/attendance",
  });
});

// An exam duty row is created or moved to another teacher: push to that teacher.
exports.onExamDutyAssigned = onDocumentWritten("schools/{sid}/exm_duties/{id}", async (e) => {
  const before = e.data?.before?.data(), after = e.data?.after?.data();
  if (!after?.staffId || before?.staffId === after.staffId) return;
  const time = after.start ? `${t12(after.start)}${after.end ? `–${t12(after.end)}` : ""}` : "";
  await notify(e.params.sid, [after.staffId], {
    type: "exam", category: "Duties", tag: "Exam Duty",
    title: `Exam duty: ${after.role ?? "Invigilator"}`,
    body: [`Grade ${after.grade ?? ""} ${after.subject ?? ""}`.trim(), [after.date, time].filter(Boolean).join(" "), after.hall ? (/hall|room/i.test(after.hall) ? after.hall : `Hall ${after.hall}`) : "", after.role ?? "Invigilator"]
      .filter(Boolean).join(" · ") + (after.reportBy ? ` · report by ${t12(after.reportBy)}` : ""),
    route: "/exam-duties",
  });
});

// A teacher asks in the app to hand an exam duty to a colleague (ed_duty_state.swap): the office hears about it in the
// admin web's bell and decides on the exam's Invigilation tab; the teacher then hears the decision. The colleague who
// receives the duty is told by onExamDutyAssigned.
exports.onExamDutySwap = onDocumentWritten("schools/{sid}/ed_duty_state/{id}", async (e) => {
  const after = e.data?.after?.data(), kind = require("./examOperations").swapChange(e.data?.before?.data(), after);
  if (!kind || !after.teacherId || !after.dutyId) return;
  const sid = e.params.sid, school = db.collection("schools").doc(sid);
  const duty = (await school.collection("exm_duties").doc(after.dutyId).get()).data();
  const paper = (await school.collection("exm_papers").doc(duty?.paperId || String(after.dutyId).replace(/^chief_/, "")).get()).data() || {};
  const grade = paper.grade ?? duty?.grade ?? "", start = paper.start || duty?.start;
  const what = [`${paper.subject || duty?.subject || "the exam"}${grade ? `, ${/^\d+$/.test(grade) ? `Grade ${grade}` : grade}` : ""}`, paper.date || duty?.date, start ? t12(start) : ""].filter(Boolean).join(" · ");
  if (kind === "requested")
    await notifyAdmin(sid, {
      category: "approvals", title: "Exam duty swap request", href: paper.cycleId ? `/exams/${paper.cycleId}?tab=invigilation` : "/exams",
      body: `${await staffName(sid, after.teacherId)} asks to give the invigilation of ${what} to ${after.swapWith || "a colleague"}. Reason: ${after.swapReason || "none given"}`.slice(0, 500),
    });
  else
    await notify(sid, [after.teacherId], {
      type: "exam", category: "Duties", tag: "Exam Duty", route: "/exam-duties",
      title: kind === "approved" ? "Duty swap approved" : "Duty swap declined",
      body: kind === "approved" ? `${what}: this duty is now with ${after.swapGivenTo || "another teacher"}.` : `${what}: the duty stays with you. Please speak to the office if you cannot attend.`,
    });
});

// ---------------------------------------------------------------------------
// Parent app (DATA_CONTRACT section 13): projections, account links, messages, parent pushes. See parent.js.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Scheduled circulars: the admin web saves com_notices with status "Scheduled" and sentAt = the publish time. Publish the
// due ones every 5 minutes (the admin web also does it while its Notices page is open; the transaction makes the two safe
// together). The Published write then runs onNoticePublished / onNoticeForParents like a notice sent now.
// ---------------------------------------------------------------------------
const { onSchedule } = require("firebase-functions/v2/scheduler");
async function publishDueNotices(now = Date.now()) {
  const snap = await db.collectionGroup("com_notices").where("status", "==", "Scheduled").get();
  let published = 0;
  for (const d of snap.docs) {
    const at = Date.parse(d.get("sentAt") ?? "");
    if (!Number.isFinite(at) || at > now) continue;
    const sid = d.ref.parent.parent?.id;
    const done = await db.runTransaction(async (tx) => {
      const cur = await tx.get(d.ref);
      if (cur.get("status") !== "Scheduled") return false; // the admin web got there first
      tx.update(d.ref, { status: "Published", delivered: 0, read: 0, acked: 0, updatedAt: new Date().toISOString(), updatedBy: "functions" });
      tx.set(db.collection("schools").doc(sid).collection("com_log").doc(), {
        noticeId: d.id, action: "Sent (scheduled)", audience: cur.get("audience") ?? "", channels: cur.get("channels") ?? [],
        recipients: Number(cur.get("recipients")) || 0, at: new Date().toISOString(), by: "functions",
      });
      return true;
    });
    if (done) published++;
  }
  if (published) logger.info("scheduled notices published", { published });
  return published;
}
exports.publishScheduledNotices = onSchedule({ schedule: "every 5 minutes", timeZone: "Asia/Kolkata" }, async () => { await publishDueNotices(); });
exports.publishScheduledNotices.runFor = publishDueNotices; // tools/e2e: run the check without the scheduler

// ---------------------------------------------------------------------------
// A teacher withdraws a pending leave or regularization (the teacher app deletes the Pending doc). Teachers cannot write
// approvals, so the admin queue kept a pending mirror for a request that no longer exists: remove it here.
// ---------------------------------------------------------------------------
async function dropPendingMirrors(sid, source, sourceId) {
  const col = db.collection("schools").doc(sid).collection("approvals");
  const snap = await col.where("sourceId", "==", sourceId).get();
  const rows = snap.docs.filter((d) => (d.get("source") ?? source) === source && String(d.get("status") ?? "pending").toLowerCase() === "pending");
  await Promise.all(rows.map((d) => d.ref.delete()));
  if (rows.length) logger.info("withdrawn request: approval mirror removed", { sid, source, sourceId, removed: rows.length });
  return rows.length;
}
exports.onStaffLeaveWithdrawn = onDocumentDeleted("schools/{sid}/staff_leaves/{id}", async (e) => {
  if (e.data?.data()?.status !== "Pending") return;
  await dropPendingMirrors(e.params.sid, "staff_leaves", e.params.id);
});
exports.onRegularizationWithdrawn = onDocumentDeleted("schools/{sid}/staff_regularizations/{id}", async (e) => {
  if (e.data?.data()?.status !== "Pending") return;
  await dropPendingMirrors(e.params.sid, "staff_regularizations", e.params.id);
});

const shared = {};
Object.assign(exports, require("./parent")({ db, notify, chunk, clsLabel, DEAD_TOKEN, shared }));
Object.assign(exports, require("./requests")({ db, notify, notifyAdmin, notifyStaffApp, shared }));
{ const { sendChatMeetingReminders } = require("./chatMeetings")({ db, notify, shared }); Object.assign(exports, { sendChatMeetingReminders }); }
{ const { sendClassReminders } = require("./classReminders")({ db, notify, shared }); Object.assign(exports, { sendClassReminders }); }
{ const { homeworkSchedule } = require("./homeworkSchedule")({ db, notify, shared }); Object.assign(exports, { homeworkSchedule }); }
// Online tests (DATA_CONTRACT section 13.12): par_tests copies, parent submissions graded into ts_test_results. See onlineTests.js.
{ const { onTestForParents, onTestSubmitted, onTestResultWritten } = require("./onlineTests")({ db, shared }); Object.assign(exports, { onTestForParents, onTestSubmitted, onTestResultWritten }); }
// Behaviour logs and document requests shared with parents (classShare.js, DATA_CONTRACT 13.12)
Object.assign(exports, require("./classShare")({ db, notify, shared }));
Object.assign(exports, require("./parentLogin"));
{ const { onCircularStateForReceipts, onParentNoticeRead } = require("./noticeReceipts"); Object.assign(exports, { onCircularStateForReceipts, onParentNoticeRead }); }
// an approved student leave marks the student's absences in its dates Excused (A -> E), reverted exactly (leaveExcuse.js)
Object.assign(exports, require("./leaveExcuse")({ db }));

// ---------------------------------------------------------------------------
// Transport (DATA_CONTRACT section 14): bus attendance alerts to parents, crew leave requests in the admin bell. See transport.js.
// ---------------------------------------------------------------------------
Object.assign(exports, require("./transport")({ db, notifyAdmin, ...shared }));
// Replacement (cover) crew while a driver / helper is on leave (DATA_CONTRACT 14.12). See busCovers.js.
Object.assign(exports, require("./busCovers")({ db, ...shared }));
// Staff tasks (DATA_CONTRACT 18): assignee push in the Staff app, admin bell on Done. See staffTasks.js.
Object.assign(exports, require("./staffTasks")({ db, notifyAdmin }));

// ---------------------------------------------------------------------------
// Owner console (DATA_CONTRACT section 16): callable actions for product owners. See owner.js.
// ---------------------------------------------------------------------------
Object.assign(exports, require("./owner"));

Object.assign(exports, require("./staff"));

Object.assign(exports, require("./classRolls"));
const classTeacherStudents = require("./classTeacherStudents");
exports.getClassStudentDetails = classTeacherStudents.getClassStudentDetails;
exports.updateClassStudentDetails = classTeacherStudents.updateClassStudentDetails;
// Automatic roll numbers for students joining a division (set_config/rolls, DATA_CONTRACT section 3a).
exports.onStudentRollNeeded = require("./studentRolls").onStudentRollNeeded;
Object.assign(exports, require("./feePayments"));
Object.assign(exports, require("./feeInvoiceStatus"));
Object.assign(exports, require("./teachingAccess"));
{
  const { onStaffHrWritten, onStaffPayrollAccountWritten, onStaffPayrollPaymentWritten, onRolePolicyWritten, onRoleSalaryWritten, applySalaryIncrements } = require("./staffSelf");
  Object.assign(exports, { onStaffHrWritten, onStaffPayrollAccountWritten, onStaffPayrollPaymentWritten, onRolePolicyWritten, onRoleSalaryWritten, applySalaryIncrements });
}

exports.onAppPushQueued = require("./appMessaging").onAppPushQueued;
exports.sendCalendarAppReminders = require("./eventReminders").sendCalendarAppReminders;
// Evening-before reminders for the academic calendar's holidays, exams and terms (calendarReminders.js).
exports.sendAcademicCalendarReminders = require("./calendarReminders").sendAcademicCalendarReminders;

exports.manageAdminMfa = require("./adminMfa").manageAdminMfa;

exports.manageAcademicRollover = require("./academicRollover").manageAcademicRollover;
exports.onAcademicRolloverStarted = require("./academicRollover").onAcademicRolloverStarted;

Object.assign(exports, require("./examPublication")({ db, ...shared }));
// The academic calendar and each division's exam timetable, for the apps (mobileCalendar.js).
Object.assign(exports, require("./mobileCalendar")({ db }));
// Graded assignments: the plan for the apps and each student's marks for parents (assignmentPlan.js).
Object.assign(exports, require("./assignmentPlan")({ db }));
// Exam-day morning reminder to parents: subject and time (examDayReminders.js).
Object.assign(exports, require("./examDayReminders")({ db, ...shared }));
exports.manageExamination = require("./examManagement").manageExamination;
exports.downloadExamReport = require("./examReportPdf").downloadExamReport;
exports.openExamReport = require("./examReportPdf").openExamReport;
for (const [name, handler] of Object.entries(require("./examEvents"))) if (handler?.__endpoint) exports[name] = handler;
// Mark sheets and class results (EXAMS_SHEETS_RESULTS_CONTRACT.md): the actions live in manageExamination; the
// triggers (syncExamSheetSummary, auditExamSheet, notifyExamSheetReviewed) are exported by the loop above and the
// scheduled class-result publication runs inside publishScheduledExams.

// Public school directory for the apps' sign-in screens (choose the institution before signing in).
exports.listInstitutions = require("./institutions").listInstitutions;
