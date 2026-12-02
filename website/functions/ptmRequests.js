// Meeting requests (DATA_CONTRACT 13.7a): pure helpers of onPtmRequestWritten (parent.js).
// The parent asks one of the child's teachers (status "Requested"); the teacher schedules it with a time and a room
// (in person) or a Google Meet link (online), declines, cancels or completes it; the parent may cancel.

const str = (v) => String(v ?? "").trim();
const placeOf = (r) => (r?.mode === "Virtual" ? "Google Meet" : ["In person", str(r?.room)].filter(Boolean).join(" · "));
const modeLabel = (m) => (m === "Virtual" ? "Online" : m === "In-Person" ? "In person" : "");
const moved = (a, b) => ["startMs", "mins", "mode", "room", "link"].some((k) => str(a?.[k]) !== str(b?.[k]));

/**
 * What changed, as the notices to send: [{to: "teacher"|"parents", key, title, body}].
 * `who` = "Asha (5-B)", `when` = IST time of the meeting ("Thu 29 Oct, 4:30 pm").
 * `key` is stable per event so a retried trigger does not notify twice.
 */
function requestNotices(before, after, { who, when }) {
  if (!after) return [];
  const teacher = str(after.teacher) || "Teacher";
  const was = before?.status, now = after.status;
  const out = [];
  if (!before && now === "Requested") {
    out.push({
      to: "teacher", key: "new", title: `Meeting request: ${who}`,
      body: [modeLabel(after.mode), str(after.preferred), str(after.agenda)].filter(Boolean).join(" · ").slice(0, 300),
    });
  }
  if (now === "Scheduled" && was !== "Scheduled") {
    out.push({ to: "parents", key: `sch${after.startMs ?? ""}`, title: `Meeting scheduled with ${teacher}`, body: [when, placeOf(after), str(after.note)].filter(Boolean).join(" · ").slice(0, 300) });
  } else if (now === "Scheduled" && was === "Scheduled" && moved(before, after)) {
    out.push({ to: "parents", key: `re${after.startMs ?? ""}_${str(after.mode)}`, title: "Meeting rescheduled", body: [teacher, when, placeOf(after)].filter(Boolean).join(" · ").slice(0, 300) });
  }
  if (now === "Declined" && was !== "Declined") {
    out.push({ to: "parents", key: "dec", title: "Meeting request declined", body: [teacher, str(after.declineReason)].filter(Boolean).join(" · ").slice(0, 300) });
  }
  if (now === "Cancelled" && was !== "Cancelled") {
    if (after.cancelledBy === "parent") {
      out.push({ to: "teacher", key: "cx", title: `Meeting cancelled: ${who}`, body: [was === "Scheduled" ? when : "Request withdrawn", "cancelled by the parent"].filter(Boolean).join(" · ") });
    } else {
      const by = after.cancelledBy === "teacher" ? `Meeting cancelled by ${teacher}` : "Meeting cancelled";
      out.push({ to: "parents", key: "cx", title: by, body: [after.cancelledBy === "teacher" ? "" : teacher, was === "Scheduled" ? when : "", str(after.cancelReason)].filter(Boolean).join(" · ").slice(0, 300) });
    }
  }
  const minutes = str(after.minutes);
  if (now === "Completed" && minutes && minutes !== str(before?.minutes)) {
    out.push({ to: "parents", key: `min${minutes.length}`, title: `Meeting notes from ${teacher}`, body: minutes.slice(0, 160) });
  }
  return out;
}

module.exports = { requestNotices, placeOf };
