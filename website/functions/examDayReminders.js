// Exam-day morning reminder (parent app): each morning of an exam day, every family of a student sitting a paper that
// day gets one notification per paper with the subject and the time.
// Runs every 30 minutes and sends only in the school's morning (06:00 – 08:59 local, and before the paper starts);
// the notification id carries the day, paper and student, so a retry or a second run never repeats it.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { logger } = require("firebase-functions/v2");
const { schoolDate, schoolTimeZone } = require("./schoolTime");

const toMin = (hhmm) => { const [h, m] = String(hhmm ?? "").split(":").map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN; };
const fromMin = (min) => { const h = Math.floor(min / 60) % 24, m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
/** "10:00 AM – 11:30 AM" for a paper's start ("HH:mm") and duration (hours). */
function paperTime(paper) {
  const start = toMin(paper.start);
  if (!Number.isFinite(start)) return "";
  const length = Math.round((Number(paper.duration) || 0) * 60);
  return length > 0 ? `${fromMin(start)} – ${fromMin(start + length)}` : fromMin(start);
}
/** A paper that is sat as scheduled (published, not postponed or cancelled). */
const sitsToday = (paper, today) => paper.date === today && paper.setupPublished !== false && !["Postponed", "Cancelled"].includes(paper.scheduleStatus);

/** The reminder a family gets for one paper of one student. */
function examDayMessage(paper, student, examTitle) {
  return {
    type: "exam",
    title: `Exam today · ${paper.subject}`,
    body: [student.name, examTitle, paperTime(paper)].filter(Boolean).join("\n"),
    route: "/more/exams",
  };
}

/** The local hour (0–23) of a school's timezone. */
function localHour(now, zone) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: schoolTimeZone(zone), hour: "2-digit", hourCycle: "h23" }).format(now));
}

/** Sends the day's reminders of every school whose morning it is; returns how many notifications were queued. */
async function sendExamDayReminders(db, { notifyParents, guardiansOf }, now = Date.now()) {
  let sent = 0;
  for (const school of await db.collection("schools").listDocuments()) {
    const regional = await school.collection("set_config").doc("regional").get();
    const zone = regional.get("timezone");
    const hour = localHour(now, zone);
    if (hour < 6 || hour > 8) continue;
    const today = schoolDate(now, zone);
    const papers = (await school.collection("exm_papers").where("date", "==", today).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => sitsToday(p, today));
    if (!papers.length) continue;
    const nowMin = toMin(new Intl.DateTimeFormat("en-GB", { timeZone: schoolTimeZone(zone), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now));
    const titles = new Map();
    for (const paper of papers) {
      if (toMin(paper.start) <= nowMin) continue; // already started
      if (!titles.has(paper.cycleId)) titles.set(paper.cycleId, paper.cycleId ? (await school.collection("exm_cycles").doc(String(paper.cycleId)).get()).get("title") ?? "" : "");
      const ids = [...new Set(paper.studentIds ?? [])];
      for (let offset = 0; offset < ids.length; offset += 100) {
        const students = await db.getAll(...ids.slice(offset, offset + 100).map((id) => school.collection("students").doc(id)));
        for (const doc of students) {
          if (!doc.exists || doc.get("deleted") === true || doc.get("status") === "Inactive") continue;
          const student = { ...doc.data(), id: doc.id };
          const message = examDayMessage(paper, student, titles.get(paper.cycleId));
          sent += await notifyParents(school.id, guardiansOf([student]).map(({ uid }) => ({
            id: `exam_day_${today}_${paper.id}_${student.id}_${uid}`, uid, studentId: student.id, ...message,
          }))) ?? 0;
        }
      }
    }
  }
  return sent;
}

module.exports = ({ db, notifyParents, guardiansOf }) => ({
  sendExamDayReminders: onSchedule({ schedule: "every 30 minutes", timeZone: "Asia/Kolkata", timeoutSeconds: 540, memory: "512MiB", retryCount: 3 }, async () => {
    const sent = await sendExamDayReminders(db, { notifyParents, guardiansOf });
    if (sent) logger.info("Exam-day reminders", { sent });
  }),
});
Object.assign(module.exports, { examDayMessage, paperTime, sitsToday, localHour, remindExamDay: sendExamDayReminders });
