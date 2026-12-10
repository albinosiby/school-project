// Graded assignments of the year, for the apps. Settings → Exams & Assignments gives each grade a number of assignments
// per subject (per term or per year) and the marks each is out of; homework (`ops_homework`) is separate and never counts.
//
//  • `schools/{sid}/school/assignment_plan`: what each class owes, rebuilt when a plan, a hierarchy, a class, a subject
//    scheme or the subject catalogue changes:
//      { classes: { classId: { periods: [{id, name}], subjects: { subject: {count, maxMarks} } } } }
//    `periods` are the terms of the class's hierarchy, or [{id: "year", name: "Year"}] when the grade counts over the
//    year. A class without assignments is left out. Teachers read it to list the slots; the rules read it to check a
//    teacher's write.
//
//  • `schools/{sid}/par_assignments/{studentId}__{assignmentId}`: a student's mark in one assignment, written when
//    `exm_assignments/{classId}__{subject}__{periodId}__{number}` is saved (removed when the mark is):
//      { studentId, classId, subject, periodId, periodName, number, maxMarks, title, date, marks, updatedAt }
//    A mark that is not a whole number from 0 to maxMarks is not passed on.
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { isDeepStrictEqual } = require("node:util");
const { normalizeSubjects } = require("./subjectCatalog");

const KNOWN = { science: "science", sci: "science", commerce: "commerce", com: "commerce", humanities: "humanities", arts: "humanities", hum: "humanities" };
/** As school-dash `streamIdOf`: a known stream, a `course_…` id, else "". */
const streamOf = (row) => { const key = String(row.streamId ?? row.stream ?? "").trim().toLowerCase(); return KNOWN[key] ?? (/^course_[a-z0-9]+(?:_[a-z0-9]+)*$/.test(key) ? key : ""); };
const groupKey = (row) => `${row.grade}:${streamOf(row)}`;
const docIdOf = (prefix, key) => prefix + key.replace(/:$/, "").replace(":", "_");
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** `school/assignment_plan` from the settings (as school-dash plannedAssignments.ts `assignmentSlots`). */
function assignmentPlanDoc({ classes, plans, patterns, schemes, catalog }) {
  const out = {};
  for (const row of classes) {
    if (!row || row.deleted === true || !row.grade) continue;
    const key = groupKey(row);
    const a = plans.find((p) => p.id === docIdOf("plan_", key))?.assignments;
    if (!a || a.enabled !== true) continue;
    const count = whole(a.count, 1, 50) ? a.count : 2, maxMarks = whole(a.maxMarks, 1, 1000) ? a.maxMarks : 10;
    const scheme = schemes.find((s) => s.id === docIdOf("scheme_", key));
    const names = [...new Set([...(scheme?.subjects ?? []).map((s) => s?.subject), ...(Array.isArray(row.subjects) ? row.subjects : [])].filter((s) => typeof s === "string" && s.trim()))];
    const subjects = {};
    for (const subject of (names.length ? names : catalog).slice().sort((x, y) => x.localeCompare(y))) {
      const own = a.subjects && typeof a.subjects === "object" ? a.subjects[subject] : undefined;
      if (own && own.enabled === false) continue;
      subjects[subject] = { count: whole(own?.count, 1, 50) ? own.count : count, maxMarks: whole(own?.maxMarks, 1, 1000) ? own.maxMarks : maxMarks };
    }
    if (!Object.keys(subjects).length) continue;
    const h = patterns.find((p) => p.deleted !== true && Array.isArray(p.grades) && p.grades.map(String).includes(String(row.grade)));
    const terms = (Array.isArray(h?.periods) ? h.periods : []).filter((p) => p?.id).map((p) => ({ id: String(p.id), name: String(p.name ?? "") }));
    out[row.id] = { periods: a.scope !== "year" && terms.length ? terms : [{ id: "year", name: "Year" }], subjects };
  }
  return { classes: out };
}

/** The parent copies of one assignment: {docId: data} for every student with a valid mark. */
function parentCopies(id, a, now) {
  if (!a || a.deleted === true || !a.classId || !a.subject) return {};
  const max = Number(a.maxMarks) || 0, out = {};
  for (const [studentId, marks] of Object.entries(a.marks && typeof a.marks === "object" ? a.marks : {})) {
    if (!whole(marks, 0, max)) continue;
    out[`${studentId}__${id}`] = { studentId, classId: a.classId, subject: a.subject, periodId: String(a.periodId ?? ""), periodName: String(a.periodName ?? ""), number: Number(a.number) || 0,
      maxMarks: max, title: String(a.title ?? ""), date: String(a.date ?? ""), marks, updatedAt: now };
  }
  return out;
}

module.exports = ({ db }) => {
  const S = (sid) => db.collection("schools").doc(sid);
  const rows = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));

  async function publishPlan(sid) {
    const [classes, plans, patterns, schemes, subjects, assignments] = await Promise.all([S(sid).collection("classes").get(), S(sid).collection("set_assessment_plans").get(), S(sid).collection("set_academic_patterns").get(),
      S(sid).collection("set_subject_schemes").get(), S(sid).collection("set_config").doc("subjects").get(), S(sid).collection("assignments").get()]);
    const classRows = rows(classes);
    // the subject catalogue: saved in Settings, else the subjects classes and teaching assignments name
    const saved = subjects.exists ? subjects.get("subjects") : [...classRows.flatMap((c) => c.subjects ?? []), ...rows(assignments).map((a) => a.subject ?? "")].map((name) => ({ name, active: true }));
    const catalog = normalizeSubjects(saved).filter((s) => s.active !== false).map((s) => s.name);
    const data = assignmentPlanDoc({ classes: classRows, plans: rows(plans), patterns: rows(patterns), schemes: rows(schemes), catalog });
    const ref = S(sid).collection("school").doc("assignment_plan");
    if (!isDeepStrictEqual((await ref.get()).data(), data)) await ref.set(data);
  }

  async function fanOut(sid, id, before, after) {
    const now = new Date().toISOString();
    const was = parentCopies(id, before, now), is = parentCopies(id, after, now);
    const batch = db.batch();
    let writes = 0;
    for (const [docId, data] of Object.entries(is)) {
      if (was[docId] && isDeepStrictEqual({ ...was[docId], updatedAt: "" }, { ...data, updatedAt: "" })) continue;
      batch.set(S(sid).collection("par_assignments").doc(docId), data); writes++;
    }
    for (const docId of Object.keys(was)) if (!is[docId]) { batch.delete(S(sid).collection("par_assignments").doc(docId)); writes++; }
    if (writes) await batch.commit();
  }

  const plan = (document, only) => onDocumentWritten({ document, retry: true }, (e) => (!only || only.includes(e.params.id) ? publishPlan(e.params.sid) : undefined));
  return {
    onAssignmentPlanSettingsChanged: plan("schools/{sid}/set_assessment_plans/{id}"),
    onAssignmentPlanPatternChanged: plan("schools/{sid}/set_academic_patterns/{id}"),
    onAssignmentPlanSchemeChanged: plan("schools/{sid}/set_subject_schemes/{id}"),
    onAssignmentPlanSubjectsChanged: plan("schools/{sid}/set_config/{id}", ["subjects"]),
    onAssignmentPlanClassChanged: onDocumentWritten({ document: "schools/{sid}/classes/{id}", retry: true }, (e) => {
      const b = e.data?.before?.data(), a = e.data?.after?.data();
      const shape = (c) => c && [c.grade, c.streamId ?? c.stream, c.subjects, c.deleted === true];
      return isDeepStrictEqual(shape(b), shape(a)) ? undefined : publishPlan(e.params.sid);
    }),
    onAssignmentMarksWritten: onDocumentWritten({ document: "schools/{sid}/exm_assignments/{id}", retry: true }, (e) => fanOut(e.params.sid, e.params.id, e.data?.before?.data(), e.data?.after?.data())),
  };
};
Object.assign(module.exports, { assignmentPlanDoc, parentCopies });
