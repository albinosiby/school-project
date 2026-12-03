// Push for bus crew (DATA_CONTRACT 14.11): drivers (Driver app) and bus helpers (Edvio Staff app). Pure helpers of the
// triggers in transport.js; delivery goes through appMessaging().direct() (dedupe key per event).
const { effectiveCheckIn, roleTiming } = require("./rolePolicies");

/** Where each app opens a crew notice: the Driver app and the Staff app use different paths. */
const ROUTES = {
  driver: { leave: "/profile/leave", home: "/home", attendance: "/profile/attendance" },
  attendant: { leave: "/leave", home: "/bus", attendance: "/attendance" },
};
const crewRoute = (role, kind) => (ROUTES[role] ?? ROUTES.driver)[kind] ?? "/home";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ymd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? "")); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null; };
/** "2026-12-05" -> "5 Dec" ("" when not a date) */
const dayLabel = (iso) => { const a = ymd(iso); return a ? `${a.d} ${MON[a.m]}` : ""; };
/** "4–5 Dec", "30 Nov – 2 Dec", "4 Dec" */
function rangeLabel(from, to) {
  const a = ymd(from), b = ymd(to || from);
  if (!a) return "";
  if (!b || (to || from) === from) return dayLabel(from);
  return a.m === b.m && a.y === b.y ? `${a.d}–${b.d} ${MON[a.m]}` : `${dayLabel(from)} – ${dayLabel(to)}`;
}

const busLabel = (bus) => (bus?.number ? (/^bus\b/i.test(String(bus.number).trim()) ? String(bus.number).trim() : `Bus ${bus.number}`) : String(bus?.label ?? bus?.bus ?? "").trim() || "your bus");

/**
 * tr_crew before/after → the crew member's notice when their bus changes, or null.
 * `bus` = the new tr_buses doc (null when the crew member was taken off a bus).
 */
function busChangeMessage(before, after, bus) {
  if (!after || !before) return null;
  const was = String(before.busId ?? ""), now = String(after.busId ?? "");
  if (was === now) return null;
  // a cover (14.12) ending sends nothing: the cover heard at assignment, the bus simply goes back
  if (before.coverFor && !after.coverFor) return null;
  const role = after.role === "attendant" ? "attendant" : "driver";
  if (!now) {
    return { type: "transport", title: "Removed from your bus", body: `You are no longer on ${String(before.bus ?? "").trim() || "your bus"}. The transport office will assign a bus.`, route: role === "driver" ? "/home" : "/home" };
  }
  const route = String(bus?.routeName ?? "").trim();
  const until = after.coverFor ? dayLabel(after.coverUntil) : "";
  return {
    type: "transport", title: after.coverFor ? `Covering ${busLabel(bus ?? { bus: after.bus })}${until ? ` until ${until}` : ""}` : was ? "Your bus has changed" : "Bus assigned",
    body: [busLabel(bus), route, bus?.regNo ? String(bus.regNo) : ""].filter(Boolean).join(" · "),
    route: crewRoute(role, "home"),
  };
}

const minutes = (hhmm) => { const [h, m] = String(hhmm ?? "").split(":").map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : NaN; };
const t12 = (hhmm) => { const v = minutes(hhmm); if (!Number.isFinite(v)) return ""; const h = Math.floor(v / 60), m = v % 60; return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };

/** The reminder goes in the 15 minutes before the check-in deadline (the scheduler runs every 15 minutes). */
function reminderDue(nowHHmm, checkInBy = "06:30") {
  const now = minutes(nowHHmm), by = minutes(checkInBy);
  return Number.isFinite(now) && Number.isFinite(by) && now >= by - 15 && now < by;
}

/**
 * Should this crew member get today's check-in reminder? Active, on a bus, signed up (authUid), not on leave today,
 * not checked in yet.
 */
function needsCheckInReminder(crew, today, day) {
  if (!crew || !crew.authUid || !crew.busId || crew.deleted) return false;
  if ((crew.status ?? "Active") !== "Active") return false;
  if (crew.leaveFrom && crew.leaveFrom <= today && (crew.leaveTo || crew.leaveFrom) >= today) return false;
  if (day && (day.in || day.status === "Leave")) return false;
  return true;
}

/**
 * A crew member's check-in time: their role's (set_role_policies/driver or /bus-attendant .checkIn), else the transport
 * office's `fallback` (tr_settings/policy.checkInBy).
 */
function crewCheckInBy(role, rolePolicies, fallback) {
  return effectiveCheckIn(roleTiming(role === "attendant" ? rolePolicies?.attendant : rolePolicies?.driver), fallback);
}

function checkInReminder(role, checkInBy) {
  return { type: "attendance", title: "Check in for today", body: `Please check in by ${t12(checkInBy)} before your trip.`, route: crewRoute(role === "attendant" ? "attendant" : "driver", "home") };
}

/**
 * tr_trips before/after → the guardians' "trip started" notice (parent app, opens Track Live), or null. Sent once, when
 * the trip goes from scheduled to active on its own day.
 */
function tripStartedNotice(before, after, today, bus) {
  if (!after || after.status !== "active" || before?.status === "active" || after.date !== today) return null;
  const label = busLabel(bus ?? { number: "", bus: after.bus });
  return after.kind === "drop"
    ? { title: "Bus has left school", body: `${label} has left school for the afternoon drop. Track it live.`, route: "/home/track" }
    : { title: "Bus is on its way", body: `${label} has started the morning pickup. Track it live.`, route: "/home/track" };
}

module.exports = { tripStartedNotice, busLabel, dayLabel, rangeLabel, crewRoute, busChangeMessage, reminderDue, needsCheckInReminder, crewCheckInBy, checkInReminder, t12 };
