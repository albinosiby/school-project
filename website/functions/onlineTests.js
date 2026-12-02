// Online tests (DATA_CONTRACT section 13.10). The teacher's `ts_tests/{testId}` (teacher-private, holds the answer key)
// reaches the class this way:
//   - onTestForParents: every published test (status upcoming / live / completed; never a draft) is mirrored to
//     par_tests/{studentId}_{testId} for each active student of the class, WITHOUT the answer key (`correct`). The
//     copy carries the answer window (opensAtMs .. endsAtMs, submissions accepted until closesAtMs) once the teacher
//     starts the test. Parents hear about it when it is published and when it goes live (if `notify` is set), and
//     get the score when the teacher ends the test (results are published with "End Test & Publish Results").
//   - onTestSubmitted: a guardian's one-off par_test_submissions/{studentId}_{testId} (rules: own child, test live,
//     inside the window, answer keys = the test's question ids) is graded against the key: multiple choice and
//     true / false automatically, short answers wait for the teacher. The result is ts_test_results/{testId}_{studentId}
//     (teacherId = the test's teacher, so the teacher app / portal read it like any ts_ collection).
//   - onTestResultWritten: when the teacher marks short answers (ts_test_results.manual.{questionId}), the score is
//     recomputed; the parent copy and, for an ended test, the results summary on ts_tests (submitted, avg %, high,
//     low) follow.
const { FieldValue } = require("firebase-admin/firestore");
const { onDocumentCreated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { labelToClassId } = require("./classIdentity");

const PUBLISHED = ["upcoming", "live", "completed"];
const GRACE_MINS = 5, SLACK_MS = 60e3, MAX_SHORT = 2000;

const int = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : d);
const str = (v, d = "") => (v === undefined || v === null ? d : String(v));
const isoOk = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Drafts, deleted and unknown statuses stay with the teacher. */
const testHidden = (t) => !t || t.deleted === true || !PUBLISHED.includes(String(t.status ?? ""));

/** The test's class: `classId` (written by the apps since online tests went live), else the "10-B" label. */
const classIdOf = (t) => (typeof t?.classId === "string" && t.classId ? t.classId : t?.cls ? labelToClassId(String(t.cls)) : "");

const questionsOf = (t) => (Array.isArray(t?.questions) ? t.questions : [])
  .filter((q) => q && typeof q === "object" && typeof q.id === "string" && q.id);
const isTrueFalse = (q) => /true\s*\/\s*false/i.test(str(q.type));
const isMcq = (q) => str(q.type, "MCQ") === "MCQ";
/** Multiple choice and true / false are marked automatically; everything else (short answers) by the teacher. */
const autoGraded = (q) => isMcq(q) || isTrueFalse(q);
const marksOf = (q) => Math.max(0, int(q.marks, 1));
const optionCount = (q) => (isTrueFalse(q) ? 2 : Array.isArray(q.options) ? q.options.length : 0);
const totalOf = (t) => questionsOf(t).reduce((a, q) => a + marksOf(q), 0);

/** The answer window once the teacher has started the test (startedAt): the timer runs `duration` minutes, submissions
 *  are accepted a minute longer (network), plus 5 minutes with the grace period. */
function windowOf(t) {
  if (!isoOk(t?.startedAt)) return { opensAtMs: null, endsAtMs: null, closesAtMs: null };
  const opensAtMs = Date.parse(t.startedAt);
  const endsAtMs = opensAtMs + Math.max(1, int(t.duration, 45)) * 60e3;
  return { opensAtMs, endsAtMs, closesAtMs: endsAtMs + SLACK_MS + (t.grace === true ? GRACE_MINS * 60e3 : 0) };
}

/** What every parent of the class sees: the paper without the answer key. */
function parentCopy(t, id) {
  const qs = questionsOf(t);
  return {
    testId: id, classId: classIdOf(t), title: str(t.title), subject: str(t.subject), type: str(t.type, "Unit Test"), code: str(t.code),
    status: str(t.status), date: str(t.date), time: str(t.time, "09:30"), duration: int(t.duration, 45), cutoff: int(t.cutoff, 36),
    grace: t.grace === true, nq: qs.length, totalMarks: totalOf(t),
    questions: qs.map((q) => ({
      id: q.id, section: str(q.section, "A"), type: str(q.type, "MCQ"), prompt: str(q.prompt), marks: marksOf(q),
      options: isTrueFalse(q) ? ["True", "False"] : isMcq(q) && Array.isArray(q.options) ? q.options.map((o) => str(o)) : [],
    })),
    questionIds: qs.map((q) => q.id),
    startedAt: isoOk(t.startedAt) ? t.startedAt : null,
    ...windowOf(t),
    resultsPublished: t.status === "completed",
  };
}

/** The answers worth keeping: the test's own questions only; an option index in range for multiple choice and
 *  true / false (0 = True), trimmed text up to 2000 characters for short answers; blanks dropped. */
function cleanAnswers(t, raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const q of questionsOf(t)) {
    const a = raw[q.id];
    if (autoGraded(q)) {
      if (typeof a === "number" && Number.isInteger(a) && a >= 0 && a < optionCount(q)) out[q.id] = a;
    } else if (typeof a === "string" && a.trim()) {
      out[q.id] = a.trim().slice(0, MAX_SHORT);
    }
  }
  return out;
}

/**
 * Marks [answers] against the key of [t]: an automatic question scores its marks when the chosen option is `correct`;
 * an answered short question scores the teacher's mark from [manual] (clamped to 0..marks) or counts as pending; an
 * unanswered one scores 0. Returns {marks: {questionId: n}, score, total, pending, percent}.
 */
function gradeAnswers(t, answers, manual) {
  const marks = {};
  let score = 0, total = 0, pending = 0;
  for (const q of questionsOf(t)) {
    const m = marksOf(q);
    total += m;
    const a = answers?.[q.id];
    if (autoGraded(q)) {
      marks[q.id] = a !== undefined && a === int(q.correct) ? m : 0;
    } else if (a === undefined || a === null || str(a).trim() === "") {
      marks[q.id] = 0;
    } else if (typeof manual?.[q.id] === "number" && Number.isFinite(manual[q.id])) {
      marks[q.id] = Math.min(m, Math.max(0, Math.round(manual[q.id])));
    } else {
      pending++;
      continue;
    }
    score += marks[q.id];
  }
  return { marks, score, total, pending, percent: total ? Math.round((score * 100) / total) : 0 };
}

const sameGrade = (g, r) => !!r && g.score === r.score && g.total === r.total && g.pending === r.pending && g.percent === r.percent
  && JSON.stringify(g.marks) === JSON.stringify(r.marks ?? {});

/** The results summary of the teacher's card: submissions, average percentage, highest and lowest score (marks). */
function summaryOf(results) {
  const rows = results.filter((r) => r && typeof r.score === "number");
  if (!rows.length) return { submitted: 0, avg: 0, high: 0, low: 0 };
  const scores = rows.map((r) => r.score);
  const total = rows.reduce((a, r) => a + (r.total || 0), 0);
  return {
    submitted: rows.length,
    avg: total ? Math.round((scores.reduce((a, b) => a + b, 0) * 100) / total) : 0,
    high: Math.max(...scores), low: Math.min(...scores),
  };
}

/** The child's part of the parent copy: submitted (any time), and the score once the results are published. */
function studentPart(t, result) {
  return {
    submission: result ? { submittedAt: result.submittedAt ?? null } : null,
    result: result && t.status === "completed"
      ? { score: result.score ?? 0, total: result.total ?? 0, percent: result.percent ?? 0, pending: result.pending ?? 0, marks: result.marks ?? {} }
      : null,
  };
}

// teachers are not pushed per submission (their card shows the count), so only the parent helpers are needed
module.exports = ({ db, shared }) => {
  const S = (sid) => db.collection("schools").doc(sid);
  const nowIso = () => new Date().toISOString();
  const safe = shared.safe ?? ((_, fn) => fn);
  const testRoute = (id) => `/more/tests/${id}`;

  async function resultsOf(sid, testId, teacherId) {
    const snap = await S(sid).collection("ts_test_results").where("testId", "==", testId).get();
    const map = new Map();
    for (const d of snap.docs) {
      const r = d.data();
      // a result counts only when it belongs to the test's teacher and student (doc id {testId}_{studentId})
      if (r.teacherId === teacherId && d.id === `${testId}_${r.studentId}`) map.set(r.studentId, r);
    }
    return map;
  }

  async function deleteWhere(q) {
    const snap = await q.get();
    for (let i = 0; i < snap.docs.length; i += 450) {
      const b = db.batch();
      snap.docs.slice(i, i + 450).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
  }

  /** Writes the real results summary onto an ended test (no write when it already matches). */
  async function refreshSummary(sid, testId, t) {
    if (t?.status !== "completed") return;
    const summary = summaryOf([...(await resultsOf(sid, testId, t.teacherId)).values()]);
    if (JSON.stringify(t.results ?? null) === JSON.stringify(summary)) return;
    await S(sid).collection("ts_tests").doc(testId).update({ results: summary, updatedAt: nowIso(), updatedBy: "functions" });
  }

  const onTestForParents = onDocumentWritten("schools/{sid}/ts_tests/{id}", safe("onTestForParents", async (e) => {
    const sid = e.params.sid, id = e.params.id;
    const before = e.data?.before?.data(), after = e.data?.after?.data();
    if (testHidden(after)) {
      if (!testHidden(before) || !after) await deleteWhere(S(sid).collection("par_tests").where("testId", "==", id));
      if (!after) {
        // the teacher deleted the test: its results and the submissions go with it
        await deleteWhere(S(sid).collection("ts_test_results").where("testId", "==", id));
        await deleteWhere(S(sid).collection("par_test_submissions").where("testId", "==", id));
      }
      return;
    }
    // a live test without a start time (started from an older app): the window starts now
    let t = after;
    if (after.status === "live" && !isoOk(after.startedAt)) {
      t = { ...after, startedAt: nowIso() };
      await e.data.after.ref.update({ startedAt: t.startedAt });
    }
    const classId = classIdOf(t);
    const roster = await shared.classRoster(sid, classId);
    const copy = parentCopy(t, id);
    const fresh = testHidden(before) || classIdOf(before) !== classId;
    const completedNow = t.status === "completed" && before?.status !== "completed";
    const changed = fresh || before?.backfilledAt !== t.backfilledAt || JSON.stringify(parentCopy(before, id)) !== JSON.stringify(copy);
    const results = changed || completedNow ? await resultsOf(sid, id, t.teacherId) : new Map();
    if (changed) {
      for (let i = 0; i < roster.length; i += 450) {
        const b = db.batch();
        for (const s of roster.slice(i, i + 450)) {
          b.set(S(sid).collection("par_tests").doc(`${s.id}_${id}`), { ...copy, studentId: s.id, ...studentPart(t, results.get(s.id)), updatedAt: nowIso() });
        }
        await b.commit();
      }
      if (before && !testHidden(before) && classIdOf(before) !== classId) {
        const keep = new Set(roster.map((s) => `${s.id}_${id}`));
        const old = await S(sid).collection("par_tests").where("testId", "==", id).get();
        await Promise.all(old.docs.filter((d) => !keep.has(d.id)).map((d) => d.ref.delete()));
      }
    }
    if (completedNow) await refreshSummary(sid, id, t);

    if (t.notify === false) return;
    const title = str(t.title, "Online test").slice(0, 80);
    const rows = [];
    const toAll = (key, heading, body, students = roster) => {
      for (const { uid, student } of shared.guardiansOf(students)) {
        rows.push({ id: `${key}_${id}_${student.id}_${uid}`, uid, studentId: student.id, type: "test", title: heading, body: body(student).slice(0, 140), route: testRoute(id) });
      }
    };
    if (fresh) toAll("tsn", `New online test: ${title}`, () => [t.subject, t.date && `${t.date} ${str(t.time)}`.trim(), `${int(t.duration, 45)} mins`].filter(Boolean).join(" · "));
    if (t.status === "live" && (fresh || before?.status !== "live")) {
      toAll("tsl", `Test is live: ${title}`, (s) => `${s.name ?? "Your child"} can take it now · ${int(t.duration, 45)} mins`);
    }
    if (completedNow) {
      const done = roster.filter((s) => results.has(s.id));
      toAll("tsr", `Result: ${title}`, (s) => {
        const r = results.get(s.id);
        return `${s.name ?? "Your child"} scored ${r.score}/${r.total}${r.pending ? ` · ${r.pending} answer${r.pending === 1 ? "" : "s"} still being marked` : ""}`;
      }, done);
    }
    if (rows.length) await shared.notifyParents(sid, rows);
  }));

  const onTestSubmitted = onDocumentCreated("schools/{sid}/par_test_submissions/{id}", safe("onTestSubmitted", async (e) => {
    const sid = e.params.sid, doc = e.data?.data();
    if (!doc?.testId || !doc?.studentId || e.params.id !== `${doc.studentId}_${doc.testId}`) return;
    const testId = String(doc.testId), studentId = String(doc.studentId);
    const [tSnap, stSnap] = await Promise.all([
      S(sid).collection("ts_tests").doc(testId).get(), S(sid).collection("students").doc(studentId).get(),
    ]);
    const t = tSnap.data();
    if (testHidden(t) || !stSnap.exists || stSnap.get("classId") !== classIdOf(t)) return;
    const ref = S(sid).collection("ts_test_results").doc(`${testId}_${studentId}`);
    // one submission per child: a result that already exists is kept
    if ((await ref.get()).exists) return;
    const answers = cleanAnswers(t, doc.answers);
    const now = nowIso();
    await ref.set(clean({
      teacherId: t.teacherId, testId, studentId, classId: classIdOf(t), name: str(stSnap.get("name")), roll: stSnap.get("roll") ?? null,
      answers, manual: {}, ...gradeAnswers(t, answers, {}),
      startedAt: isoOk(doc.startedAt) ? doc.startedAt : null, submittedAt: isoOk(doc.submittedAt) ? doc.submittedAt : now,
      uid: str(doc.uid), gradedAt: now, ord: Date.now() * 1000, updatedAt: now, updatedBy: "functions",
    }));
  }));

  const onTestResultWritten = onDocumentWritten("schools/{sid}/ts_test_results/{id}", safe("onTestResultWritten", async (e) => {
    const sid = e.params.sid, before = e.data?.before?.data(), after = e.data?.after?.data();
    const doc = after ?? before;
    if (!doc?.testId || !doc?.studentId || e.params.id !== `${doc.testId}_${doc.studentId}`) return;
    const tSnap = await S(sid).collection("ts_tests").doc(String(doc.testId)).get();
    const t = tSnap.data();
    if (!t || doc.teacherId !== t.teacherId) return;
    if (after) {
      // the teacher's marks (manual) or an edited key: recompute; the next run refreshes the copies
      const g = gradeAnswers(t, cleanAnswers(t, after.answers), after.manual);
      if (!sameGrade(g, after)) {
        await e.data.after.ref.update({ ...g, gradedAt: nowIso(), updatedAt: nowIso(), updatedBy: "functions" });
        return;
      }
    }
    const copyRef = S(sid).collection("par_tests").doc(`${doc.studentId}_${doc.testId}`);
    if ((await copyRef.get()).exists) {
      const part = studentPart(t, after);
      await copyRef.update({
        submission: part.submission ?? FieldValue.delete(), result: part.result ?? FieldValue.delete(), updatedAt: nowIso(),
      });
    }
    await refreshSummary(sid, String(doc.testId), t);
    // results already out: tell the parents once the teacher has finished marking their child's answers
    if (after && t.status === "completed" && t.notify !== false && (before?.pending ?? 0) > 0 && after.pending === 0) {
      const st = await S(sid).collection("students").doc(String(doc.studentId)).get();
      const student = st.exists ? { id: st.id, ...st.data() } : null;
      if (student) {
        await shared.notifyParents(sid, shared.guardiansOf([student]).map(({ uid }) => ({
          id: `tsm_${doc.testId}_${student.id}_${uid}`, uid, studentId: student.id, type: "test",
          title: `Marked: ${str(t.title, "Online test").slice(0, 80)}`,
          body: `${student.name ?? "Your child"} scored ${after.score}/${after.total}`, route: testRoute(String(doc.testId)),
        })));
      }
    }
  }));

  return { onTestForParents, onTestSubmitted, onTestResultWritten };
};
Object.assign(module.exports, {
  testHidden, classIdOf, parentCopy, cleanAnswers, gradeAnswers, summaryOf, studentPart, windowOf, sameGrade,
});
