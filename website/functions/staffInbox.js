// Edvio Staff app notices for decisions (DATA_CONTRACT 17): pure message builders. The rows (stf_notifications) and the
// pushes go through appMessaging().direct(), keyed per decision so a retried trigger never notifies twice.

const range = (l) => (l.to && l.to !== l.from ? `${l.from} to ${l.to}` : String(l.from ?? ""));
const decided = (before, after) => !!after && before?.status !== after.status && ["Approved", "Rejected"].includes(after.status);
const note = (l) => (l.decisionNote ? ` · ${String(l.decisionNote).slice(0, 160)}` : "");

/** staff_leaves Pending → Approved/Rejected: the office staff member's leave. */
function leaveDecision(before, after) {
  if (!decided(before, after)) return null;
  return { type: "leave", title: `Leave ${after.status.toLowerCase()}`, body: `${after.type ?? "Leave"} · ${range(after)}${note(after)}`, route: "/leave" };
}

/** staff_regularizations Pending → Approved/Rejected. */
function regularizationDecision(before, after) {
  if (!decided(before, after)) return null;
  const at = after.time ? ` at ${after.time}` : "";
  return { type: "attendance", title: `Regularization ${after.status.toLowerCase()}`, body: `${after.type ?? "Punch"} on ${after.date}${at}${note(after)}`, route: "/attendance" };
}

/** tr_crew_leaves Pending → Approved/Rejected: the bus helper's leave (Transport > Leaves). */
function crewLeaveDecision(before, after) {
  if (!decided(before, after)) return null;
  const days = after.days ? ` (${after.days} day${after.days === 1 ? "" : "s"})` : "";
  return { type: "leave", title: `Leave ${after.status.toLowerCase()}`, body: `${after.type ?? "Leave"} · ${range(after)}${days}${note(after)}`, route: "/leave" };
}

module.exports = { leaveDecision, regularizationDecision, crewLeaveDecision };
