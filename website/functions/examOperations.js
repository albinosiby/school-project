// Pure operational rules shared by callable workflows, dashboard and tests.
const { assessMark, overallResult, markFingerprint } = require("./examAssessment");
const { clsLabel, labelToClassId } = require("./classIdentity");
const mins = (time) => {
  const [h, m] = String(time || "")
    .split(":")
    .map(Number);
  return h * 60 + m;
};
const end = (paper) => mins(paper.start) + Math.round(paper.duration * 60);
const timed = (p) =>
  p.date && p.start && !["Postponed", "Cancelled"].includes(p.scheduleStatus) && p.setupPlanned !== false;
const overlaps = (a, b) =>
  timed(a) && timed(b) && a.date === b.date && mins(a.start) < end(b) && mins(b.start) < end(a);
const classOf = (row) => row.classId || labelToClassId(row.cls || `${row.grade}-${row.section}`);
const covers = (paper, row) =>
  paper.classIds?.length ? paper.classIds.includes(classOf(row)) : String(paper.grade) === String(row.grade);
const participates = (paper, row) =>
  paper.scheduleStatus !== "Cancelled" &&
  covers(paper, row) &&
  (!Array.isArray(paper.studentIds) ||
    paper.studentIds.includes(row.studentId || row.id.replace(/^cand_/, "")));
const staffIds = (paper, duties) => [
  ...new Set(
    [paper.invigilatorId, ...duties.filter((d) => d.paperId === paper.id).map((d) => d.staffId)].filter(
      Boolean,
    ),
  ),
];
function scheduleErrors(changes, all, duties = [], window, events = []) {
  const errors = [];
  const merged = all.map((p) => ({ ...p, ...changes.find((c) => c.id === p.id) }));
  for (const change of changes) {
    const p = merged.find((row) => row.id === change.id);
    if (!p) {
      errors.push("Paper no longer exists.");
      continue;
    }
    if (!timed(p)) continue;
    const parsed = new Date(`${p.date}T12:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(p.date) ||
      !Number.isFinite(+parsed) ||
      parsed.toISOString().slice(0, 10) !== p.date ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.start) ||
      !Number.isFinite(p.duration) ||
      p.duration <= 0 ||
      p.duration > 6 ||
      end(p) > 1440
    ) {
      errors.push(`${p.subject}: enter a valid date, start time and duration (up to six hours).`);
      continue;
    }
    if (window && (p.date < window.start || p.date > window.end))
      errors.push(`${p.subject}: date is outside the examination window.`);
    for (const event of events)
      if (
        event.blocksExams === true &&
        !event.deleted &&
        p.date >= (event.date || event.startDate || event.start) &&
        p.date <= (event.endDate || event.end || event.date || event.startDate || event.start)
      )
        errors.push(
          `${p.subject}: conflicts with academic calendar event ${event.title || event.name || p.date}.`,
        );
    for (const other of merged) {
      if (other.id === p.id || !overlaps(p, other)) continue;
      if (
        p.classIds?.length && other.classIds?.length
          ? p.classIds.some((id) => other.classIds.includes(id))
          : p.grade === other.grade
      )
        errors.push(`${p.subject}: division conflict with ${other.subject} on ${p.date}.`);
      if (p.venue?.trim() && p.venue.trim().toLowerCase() === other.venue?.trim().toLowerCase())
        errors.push(`${p.subject}: room ${p.venue} is occupied by ${other.subject}.`);
      if (staffIds(p, duties).some((id) => staffIds(other, duties).includes(id)))
        errors.push(`${p.subject}: an invigilator is already assigned to ${other.subject} at this time.`);
    }
  }
  return [...new Set(errors)];
}
function consolidated(cycle, papers, candidates, marks, classes = []) {
  const byMark = new Map(
    marks.map((m) => [m.paperId + ":" + (m.studentId || String(m.candId).replace(/^cand_/, "")), m]),
  );
  const rows = candidates
    .map((candidate) => {
      const studentId = candidate.studentId || candidate.id.replace(/^cand_/, "");
      const classId = classOf(candidate),
        section = classes.find((c) => c.id === classId);
      const entries = papers
        .filter((p) => participates(p, candidate))
        .map((paper) => {
          const mark = byMark.get(paper.id + ":" + studentId);
          return { paper, mark, result: assessMark(mark, paper) };
        });
      const result = overallResult(entries, cycle.resultRules, cycle.scale);
      const passed = !result.complete
        ? null
        : entries.some(({ result: r }) => r.passed === false || r.state === "absent")
          ? false
          : true;
      const group =
        cycle.resultRules?.rankScope === "class-course"
          ? `${candidate.grade}:${section?.streamId || section?.stream || candidate.cls?.split("-").slice(1, -1).join("-") || ""}`
          : classId;
      return {
        ...candidate,
        classGrade: candidate.grade,
        studentId,
        classId,
        cls: candidate.cls || clsLabel(classId),
        entries,
        ...result,
        passed,
        group,
        rank: null,
      };
    })
    .filter((row) => row.entries.length > 0);
  if (cycle.resultRules?.rankScope && cycle.resultRules.rankScope !== "none")
    for (const row of rows) {
      if (row.complete && row.pct !== null)
        row.rank =
          1 +
          rows.filter(
            (other) =>
              other.group === row.group && other.complete && other.pct !== null && other.pct > row.pct,
          ).length;
    }
  return rows;
}
function readyForReport(row, rules = {}) {
  return (
    row.complete &&
    row.entries.every(({ mark, paper, result }) => {
      if (result.state === "absent") return rules.absentRule === "zero";
      if (result.state === "exempt") return true;
      return (
        result.state === "verified" &&
        mark?.verified === true &&
        mark.verificationFingerprint === markFingerprint(mark, paper)
      );
    })
  );
}
/**
 * The dates of an exam in the academic calendar after a reschedule: grown to hold the new window, never shrunk.
 * null when the exam has no dates there, or when they already hold the window.
 */
function stretchedSpan(span, window) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!span || !day.test(span.start || "") || !window || !day.test(window.start || "") || !day.test(window.end || "")) return null;
  const last = day.test(span.end || "") ? span.end : span.start;
  const start = window.start < span.start ? window.start : span.start, end = window.end > last ? window.end : last;
  return start === span.start && end === last ? null : { ...span, start, end };
}
/** "Fri, 18 Dec 2026 at 9:00 AM" from "2026-12-18" and "09:00". */
function whenText(date, start) {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !Number.isFinite(+parsed)) return "";
  const day = parsed.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const [h, m] = String(start || "").split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? `${day} at ${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` : day;
}
/** The text of the notice families and teachers get when a paper's schedule changes. */
function scheduleNotice(next = {}, reason = "") {
  const status = next.scheduleStatus || "Scheduled";
  const first = status === "Cancelled" ? "This paper is cancelled." : status === "Postponed" || !whenText(next.date, next.start) ? "Postponed: the new date will be told later." : `Rescheduled to ${whenText(next.date, next.start)}`;
  return [first, next.venue && status === "Scheduled" && `Room: ${next.venue}`, reason && `Reason: ${reason}`].filter(Boolean).join("\n");
}
module.exports = {
  scheduleErrors,
  stretchedSpan,
  scheduleNotice,
  consolidated,
  readyForReport,
  participates,
  covers,
  classOf,
  mins,
  end,
  staffIds,
  overlaps,
};

/**
 * What happened to a swap request in a teacher's duty notes (ed_duty_state): the teacher asked ("requested"), or the
 * office decided ("approved" / "declined", stamped with swapDecidedAt). Null for any other write.
 */
function swapChange(before, after) {
  if (!after) return null;
  if (after.swap && !before?.swap) return "requested";
  if (
    ["approved", "declined"].includes(after.swapDecision) &&
    after.swapDecidedAt &&
    after.swapDecidedAt !== before?.swapDecidedAt
  )
    return after.swapDecision;
  return null;
}
module.exports.swapChange = swapChange;
