// Academic-calendar reminders (all apps): the evening before a holiday, an exam or a term starts, and a week before an
// exam, everyone it concerns gets a notification. Reads `school/calendar` (mobileCalendar.js): the school's holidays go
// to the whole school, a hierarchy's terms, exams and holidays to the parents of its grades (and to the staff).
// Runs hourly and sends in the school's 17:00 hour; the source id names the day and the entry, so nothing repeats.
// Events added by hand to the school calendar (`calendar_events`) have their own reminder (eventReminders.js).
const { getFirestore } = require("firebase-admin/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { logger } = require("firebase-functions/v2");
const { schoolDate, schoolTimeZone } = require("./schoolTime");
const { appMessaging } = require("./appMessaging");

const DAY = 864e5;
const pretty = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const span = (e) => (e.end && e.end !== e.start ? `${pretty(e.start)} – ${pretty(e.end)}` : pretty(e.start));
const ROUTES = { parent: "/more/calendar", teacher: "/school-year?tab=calendar" };

/** The reminders due for a calendar when tomorrow is `tomorrow` and a week ahead is `nextWeek`: [{id, grades, message}]. */
function dueReminders(calendar, tomorrow, nextWeek) {
  const out = [];
  const add = (id, grades, title, body) => out.push({ id, grades, message: { type: "event", title, body, route: "/notifications", routes: ROUTES, urgent: false } });
  for (const h of calendar?.holidays ?? []) if (h.start === tomorrow) add(`holiday:school:${h.id}:${h.start}`, [], `Holiday tomorrow: ${h.name}`, `School is closed ${span(h)}.`);
  for (const h of calendar?.hierarchies ?? []) {
    const grades = (h.grades ?? []).map(String), who = h.name ? `${h.name}: ` : "";
    for (const e of h.holidays ?? []) if (e.start === tomorrow) add(`holiday:${h.id}:${e.id}:${e.start}`, grades, `Holiday tomorrow: ${e.name}`, `${who}no classes ${span(e)}.`);
    for (const e of h.exams ?? []) {
      if (e.start === tomorrow) add(`exam1:${h.id}:${e.key}:${e.start}`, grades, `${e.name} starts tomorrow`, `${who}${span(e)}. Check the exam timetable for each paper's day and time.`);
      if (e.start === nextWeek) add(`exam7:${h.id}:${e.key}:${e.start}`, grades, `${e.name} starts in a week`, `${who}${span(e)}.`);
    }
    for (const t of h.terms ?? []) if (t.start === tomorrow) add(`term:${h.id}:${t.id}:${t.start}`, grades, `${t.name} starts tomorrow`, `${who}${span(t)}.`);
  }
  return out;
}

async function sendCalendarReminders(now = Date.now(), service = appMessaging(), db = getFirestore()) {
  let sent = 0;
  for (const school of await db.collection("schools").listDocuments()) {
    const [regional, calendar, platform] = await Promise.all([school.collection("set_config").doc("regional").get(), school.collection("school").doc("calendar").get(), db.collection("platform_schools").doc(school.id).get()]);
    if (!calendar.exists || platform.get("status") === "suspended") continue;
    const zone = regional.get("timezone");
    if (Number(new Intl.DateTimeFormat("en-GB", { timeZone: schoolTimeZone(zone), hour: "2-digit", hourCycle: "h23" }).format(now)) !== 17) continue;
    for (const r of dueReminders(calendar.data(), schoolDate(now + DAY, zone), schoolDate(now + 7 * DAY, zone))) {
      await service.broadcast(school.id, `calendar:${r.id}`, r.message, "All School", r.grades);
      sent++;
    }
  }
  return sent;
}

exports.dueReminders = dueReminders;
exports.sendCalendarReminders = sendCalendarReminders;
exports.sendAcademicCalendarReminders = onSchedule({ schedule: "every 60 minutes", timeZone: "Asia/Kolkata", timeoutSeconds: 540, memory: "512MiB", retryCount: 3 }, async () => {
  const sent = await sendCalendarReminders();
  if (sent) logger.info("Academic calendar reminders", { sent });
});
