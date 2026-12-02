// Parent-teacher meeting bookings (DATA_CONTRACT 13.7): pure helpers of onPtmBookingWritten (parent.js).
// A booking (`ptm_bookings/{slotId}`) is cancelled by the parent (cancelledBy "parent"), the teacher on their own slot
// (cancelledBy "teacher", with a reason; staff portal / rules teacherUpdate) or the school office (cancelledBy "school").
// A cancellation frees the slot (`ptm_slots.booked` follows "has a Scheduled booking"), so it can be booked again;
// a teacher who cannot keep the time withdraws the slot afterwards (rules allow it once no booking is active).

/** The slot shows as taken while it holds a Scheduled booking. */
const slotBooked = (booking) => booking?.status === "Scheduled";

/** A Scheduled booking that is now Cancelled. */
const newlyCancelled = (before, after) => before?.status === "Scheduled" && after?.status === "Cancelled";

/**
 * Who hears about a cancellation, and what: the teacher when the parent cancelled, else the child's guardians.
 * `who` = "Asha (5-B)", `when` = "Thu 29 Oct, 4:30 pm".
 */
function cancellationNotice(after, { who, when }) {
  const reason = String(after?.cancelReason ?? "").trim();
  if (after?.cancelledBy === "parent") {
    return { to: "teacher", title: `Meeting cancelled: ${who}`, body: `${when} · cancelled by the parent` };
  }
  const teacher = String(after?.teacher ?? "").trim() || "Teacher";
  if (after?.cancelledBy === "teacher") {
    return {
      to: "parents", title: `Meeting cancelled by ${teacher}`,
      body: [when, reason, "Book another time in the app"].filter(Boolean).join(" · ").slice(0, 300),
    };
  }
  return { to: "parents", title: "Meeting cancelled", body: [teacher, when, reason].filter(Boolean).join(" · ").slice(0, 300) };
}

module.exports = { slotBooked, newlyCancelled, cancellationNotice };
