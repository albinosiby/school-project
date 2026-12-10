// What the apps show of the academic calendar and of the exam timetables.
//
//  • `schools/{sid}/school/calendar`: the school's academic calendar, rebuilt when an academic hierarchy
//    (`set_academic_patterns`) or the year (`set_config/academic_calendar`, `regional`) changes:
//      { weeklyOff, holidays: [{id, name, start, end}],
//        hierarchies: [{ id, name, grades, weeklyOff | null, terms: [{id, name, start, end}],
//                        exams: [{key, name, termName, start, end}], holidays: [{id, name, start, end}] }] }
//    `weeklyOff` is {weekday "0" Sun … "6" Sat: "all" | [weeks of the month]} (the school's, or a hierarchy's own).
//    Undated terms and exams are left out. Every signed-in member of the school may read `school/*`.
//
//  • `schools/{sid}/par_exam_timetables/{cycleId}__{classId}`: one division's timetable of a published exam, rebuilt
//    when the exam or one of its papers changes (removed when the exam is unpublished or the class no longer sits it):
//      { cycleId, classId, title, start, end, instructions, updatedAt,
//        papers: [{paperId, subject, date, start, end, duration, status}] }   // by date, then time
//    Parents read the timetables of their children's classes (rules: classId in myClasses()).
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { isDeepStrictEqual } = require("node:util");

const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const span = (v) => (v && isDay(v.start) ? { start: v.start, end: isDay(v.end) && v.end >= v.start ? v.end : v.start } : null);
const holidaysOf = (list) => (Array.isArray(list) ? list : []).filter((h) => h && typeof h.name === "string" && h.name.trim() && isDay(h.start))
  .map((h, i) => ({ id: String(h.id || `h${i}`), name: h.name.trim(), ...span(h) })).sort((a, b) => a.start.localeCompare(b.start));

/** {weekday: "all" | [weeks]} cleaned; null when nothing valid is set. */
function weeklyOffOf(value) {
  if (!value || typeof value !== "object") return null;
  const out = {};
  for (const [day, rule] of Object.entries(value)) {
    if (!/^[0-6]$/.test(day)) continue;
    if (rule === "all") out[day] = "all";
    else if (Array.isArray(rule)) { const weeks = [...new Set(rule.map(Number).filter((n) => n >= 1 && n <= 5))].sort(); if (weeks.length) out[day] = weeks; }
  }
  return out;
}

/** Sunday off: what a school that set nothing follows. */
const DEFAULT_OFF = { 0: "all" };

/** A hierarchy's exam sittings, term by term, numbered through the year (as the web's examSittings). */
function sittingsOf(periods) {
  const inYear = new Map(), seen = new Map(), out = [];
  for (const p of periods) for (const e of p.exams ?? []) inYear.set(e.key, (inYear.get(e.key) ?? 0) + (Number(e.count) || 0));
  for (const p of periods) for (const e of p.exams ?? []) for (let i = 0; i < (Number(e.count) || 0); i++) {
    const n = (seen.get(e.key) ?? 0) + 1;
    seen.set(e.key, n);
    out.push({ key: `${e.key}#${n}`, name: inYear.get(e.key) > 1 ? `${e.name} ${n}` : e.name, termName: p.name ?? "" });
  }
  return out;
}

/** `school/calendar` from the hierarchies and the school's calendar and working-week settings. */
function calendarDoc(patterns, academicCalendar, fallbackOff) {
  const schoolOff = weeklyOffOf(academicCalendar?.weeklyOff) ?? fallbackOff ?? DEFAULT_OFF;
  return {
    weeklyOff: schoolOff,
    holidays: holidaysOf(academicCalendar?.holidays),
    hierarchies: patterns.filter((h) => h && Array.isArray(h.grades)).map((h) => {
      const periods = Array.isArray(h.periods) ? h.periods : [], cal = h.calendar ?? {};
      return {
        id: h.id, name: String(h.name ?? ""), grades: h.grades.map(String), weeklyOff: weeklyOffOf(h.weeklyOff),
        terms: periods.map((p) => ({ id: p.id, name: p.name ?? "", ...span(cal.periods?.[p.id]) })).filter((t) => t.start),
        exams: sittingsOf(periods).map((s) => ({ ...s, ...span(cal.exams?.[s.key]) })).filter((e) => e.start),
        holidays: holidaysOf(cal.holidays),
      };
    }).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const toMin = (hhmm) => { const [h, m] = String(hhmm ?? "").split(":").map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN; };
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** One division's timetable of an exam, or null when the exam is not published or the class sits none of its papers. */
function examTimetableDoc(cycleId, cycle, papers, classId, now) {
  if (!cycle || cycle.deleted === true || cycle.publicationState !== "published") return null;
  const rows = papers.filter((p) => p.setupPublished !== false && isDay(p.date) && (p.classIds ?? []).includes(classId)).map((p) => {
    const start = toMin(p.start), length = Math.round((Number(p.duration) || 0) * 60);
    return {
      paperId: p.id, subject: String(p.subject ?? ""), date: p.date, start: Number.isFinite(start) ? hhmm(start) : "", end: Number.isFinite(start) && length > 0 ? hhmm(start + length) : "",
      duration: Number(p.duration) || 0, status: p.scheduleStatus || "Scheduled",
    };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  if (!rows.length) return null;
  return { cycleId, classId, title: String(cycle.title ?? ""), start: cycle.start ?? rows[0].date, end: cycle.end ?? rows.at(-1).date, instructions: String(cycle.instructions ?? ""), papers: rows, updatedAt: now };
}

module.exports = ({ db }) => {
  const S = (sid) => db.collection("schools").doc(sid);

  async function publishCalendar(sid) {
    const [patterns, calendar, regional] = await Promise.all([S(sid).collection("set_academic_patterns").get(), S(sid).collection("set_config").doc("academic_calendar").get(), S(sid).collection("set_config").doc("regional").get()]);
    // without saved working days, the off days are the ones the working-week text leaves out
    const working = require("./mobileSettings").workingDays(regional.get("workingWeek"));
    const fallback = Array.isArray(working) && working.length ? Object.fromEntries([1, 2, 3, 4, 5, 6, 7].filter((d) => !working.includes(d)).map((d) => [String(d % 7), "all"])) : null;
    const data = calendarDoc(patterns.docs.filter((d) => d.get("deleted") !== true).map((d) => ({ ...d.data(), id: d.id })), calendar.data(), fallback);
    const ref = S(sid).collection("school").doc("calendar");
    if (!isDeepStrictEqual((await ref.get()).data(), data)) await ref.set(data);
  }

  async function publishExamTimetables(sid, cycleId) {
    if (!cycleId) return;
    const [cycle, papers, existing] = await Promise.all([S(sid).collection("exm_cycles").doc(cycleId).get(), S(sid).collection("exm_papers").where("cycleId", "==", cycleId).get(), S(sid).collection("par_exam_timetables").where("cycleId", "==", cycleId).get()]);
    const rows = papers.docs.map((d) => ({ ...d.data(), id: d.id }));
    const classIds = [...new Set(rows.flatMap((p) => p.classIds ?? []))];
    const now = new Date().toISOString(), kept = new Set(), batch = db.batch();
    let writes = 0;
    for (const classId of classIds) {
      const data = examTimetableDoc(cycleId, cycle.data(), rows, classId, now);
      if (!data) continue;
      const id = `${cycleId}__${classId}`;
      kept.add(id);
      const old = existing.docs.find((d) => d.id === id)?.data();
      if (old && isDeepStrictEqual({ ...old, updatedAt: "" }, { ...data, updatedAt: "" })) continue;
      batch.set(S(sid).collection("par_exam_timetables").doc(id), data); writes++;
    }
    for (const d of existing.docs) if (!kept.has(d.id)) { batch.delete(d.ref); writes++; }
    if (writes) await batch.commit();
  }

  return {
    onMobileCalendarPatternChanged: onDocumentWritten({ document: "schools/{sid}/set_academic_patterns/{id}", retry: true }, (e) => publishCalendar(e.params.sid)),
    onMobileCalendarConfigChanged: onDocumentWritten({ document: "schools/{sid}/set_config/{id}", retry: true }, (e) => (["academic_calendar", "regional"].includes(e.params.id) ? publishCalendar(e.params.sid) : undefined)),
    onExamTimetableCycleChanged: onDocumentWritten({ document: "schools/{sid}/exm_cycles/{id}", retry: true }, (e) => publishExamTimetables(e.params.sid, e.params.id)),
    onExamTimetablePaperChanged: onDocumentWritten({ document: "schools/{sid}/exm_papers/{id}", retry: true }, async (e) => {
      const ids = new Set([e.data?.before?.get("cycleId"), e.data?.after?.get("cycleId")].filter(Boolean));
      for (const id of ids) await publishExamTimetables(e.params.sid, id);
    }),
  };
};
Object.assign(module.exports, { calendarDoc, examTimetableDoc, sittingsOf, weeklyOffOf });
