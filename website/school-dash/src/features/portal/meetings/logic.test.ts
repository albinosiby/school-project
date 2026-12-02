import { describe, expect, it } from "vitest";
import {
  addMins, blankClassMeeting, bookingBoard, cancelReasonError, teacherCancelPatch, bookingState, canJoinBooking, chatMeetingBoard, classMeetingBoard, classMeetingErrors, classMeetingFields, fmtTime,
  completePatch, declinePatch, formOf, reasonError, requestBoard, scheduleErrors, scheduleFormOf, schedulePatch, soonLabel, spanLabel,
  type ClassMeeting, type PtmBooking, type PtmRequest, type ScheduleForm,
} from "./logic";

const at = (d: string, t: string) => new Date(`${d}T${t}:00`).getTime();

describe("class meetings (pm_meetings)", () => {
  it("formats times and the soon label like the app", () => {
    expect(addMins("23:30", 60)).toBe("00:30");
    expect(fmtTime("14:05")).toBe("2:05 PM");
    expect(fmtTime("00:15")).toBe("12:15 AM");
    expect(spanLabel({ time: "10:00", mins: 45 })).toBe("10:00 AM – 10:45 AM");
    expect(soonLabel("2026-11-27", "2026-11-27")).toBe("Today");
    expect(soonLabel("2026-11-28", "2026-11-27")).toBe("Tomorrow");
    expect(soonLabel("2026-12-01", "2026-11-27")).toBe("In 4 days");
    expect(soonLabel("2026-12-31", "2026-11-27")).toBe("");
    expect(soonLabel("2026-11-20", "2026-11-27")).toBe("Overdue");
  });

  it("splits upcoming, drafts and completed and counts this week", () => {
    const rows: ClassMeeting[] = [
      { id: "a", title: "A", classId: "c", date: "2026-12-10", time: "10:00", status: "upcoming" },
      { id: "b", title: "B", classId: "c", date: "2026-11-29", time: "10:00", status: "upcoming" },
      { id: "c", title: "C", classId: "c", date: "2026-11-01", time: "10:00", status: "completed" },
      { id: "d", title: "D", classId: "c", date: "2026-11-02", time: "10:00", status: "completed" },
      { id: "e", title: "E", classId: "c", date: "2026-11-30", time: "10:00", status: "draft" },
      { id: "f", title: "F", classId: "c", date: "2026-11-30", time: "10:00", deleted: true },
    ];
    const b = classMeetingBoard(rows, "2026-11-27");
    expect(b.upcoming.map((m) => m.id)).toEqual(["b", "a"]);
    expect(b.drafts.map((m) => m.id)).toEqual(["e"]);
    expect(b.completed.map((m) => m.id)).toEqual(["d", "c"]);
    expect(b.thisWeek).toBe(1);
  });

  it("validates a send strictly and a draft loosely", () => {
    const now = new Date(2026, 10, 27, 12);
    const f = { ...blankClassMeeting("2026-11-27"), title: "", classId: "" };
    expect(classMeetingErrors(f, now, true)).toEqual({ title: "Enter a title", classId: "Choose the class to invite" });
    expect(classMeetingErrors({ ...f, title: "PTM", classId: "cls_10B", date: "2026-11-26" }, now, false)).toEqual({
      venue: "Enter where parents should come", date: "Choose a future date and time", agenda: "Add at least one agenda topic",
    });
    expect(classMeetingErrors({ ...f, title: "PTM", classId: "cls_10B", online: true, link: "https://zoom.us/1", agenda: ["Marks"] }, now, false)).toEqual({
      link: "Use a Google Meet link like https://meet.google.com/abc-defg-hij",
    });
    expect(classMeetingErrors({ ...f, title: "PTM", classId: "cls_10B", venue: "Room 4", agenda: ["Marks"] }, now, false)).toEqual({});
  });

  it("writes the app's Meeting shape", () => {
    const f = { ...blankClassMeeting("2026-11-27", "cls_10B", "R1"), title: " Term review ", online: true, link: "meet.google.com/abc-defg-hij", agenda: ["Marks ", ""], mins: 45 };
    expect(classMeetingFields(f, { classLabel: "10-B", total: 32, draft: false })).toEqual({
      title: "Term review", classId: "cls_10B", audience: "10-B • All Parents", category: "PTM General", format: "Online Meeting", date: "2026-11-30", time: "10:00", mins: 45,
      venue: "Google Meet", link: "https://meet.google.com/abc-defg-hij", agenda: [{ title: "Marks", mins: 0, objective: "", resource: null }], total: 32,
      status: "upcoming", invite: true, whatsapp: false,
    });
    const inPerson = classMeetingFields({ ...f, online: false, venue: " Hall " }, { classLabel: "10-B", total: 1, draft: true });
    expect(inPerson).toMatchObject({ format: "In-Person Meeting", venue: "Hall", link: "", status: "draft" });
    expect(formOf({ id: "x", title: "T", classId: "c", format: "In-Person Meeting", venue: "Hall", date: "2026-12-01", time: "09:00", agenda: [{ title: "A", mins: 0 }], invite: false }))
      .toMatchObject({ online: false, venue: "Hall", link: "", agenda: ["A"], invite: false, mins: 60 });
  });
});

describe("teacher cancellations", () => {
  it("needs a reason to cancel and writes only the cancellation fields", () => {
    expect(cancelReasonError("  ")).toBe("Tell the parent why the meeting is cancelled");
    expect(cancelReasonError("x".repeat(501))).toBe("At most 500 characters");
    expect(cancelReasonError("Exam duty")).toBe("");
    expect(teacherCancelPatch(" Exam duty ", "T")).toEqual({ status: "Cancelled", cancelledBy: "teacher", cancelReason: "Exam duty", cancelledAt: "T" });
  });
});

describe("parent bookings (ptm_slots / ptm_bookings)", () => {
  const now = at("2026-11-27", "12:00");
  const b = (id: string, start: string, extra: Partial<PtmBooking> = {}): PtmBooking => ({ id, slotId: id, teacherId: "stf_1", startMs: at("2026-11-27", start), mins: 20, status: "Scheduled", mode: "Virtual", link: "https://meet.google.com/abc-defg-hij", ...extra });

  it("tells where a booking stands and when Join is open", () => {
    expect(bookingState(b("1", "14:00"), now)).toBe("upcoming");
    expect(bookingState(b("1", "11:50"), now)).toBe("live");
    expect(bookingState(b("1", "10:00"), now)).toBe("ended");
    expect(bookingState(b("1", "14:00", { status: "Cancelled" }), now)).toBe("cancelled");
    expect(bookingState(b("1", "10:00", { status: "Missed" }), now)).toBe("missed");
    expect(canJoinBooking(b("1", "12:09"), now)).toBe(true);
    expect(canJoinBooking(b("1", "12:11"), now)).toBe(false);
    expect(canJoinBooking(b("1", "11:50", { mode: "In-Person" }), now)).toBe(false);
    expect(canJoinBooking(b("1", "11:50", { link: "" }), now)).toBe(false);
  });

  it("lists own bookings: upcoming soonest first, the rest latest first", () => {
    const board = bookingBoard([b("s2", "14:00"), b("s5", "13:00"), b("old", "09:00"), b("x", "14:00", { status: "Cancelled" }), b("o", "14:00", { teacherId: "stf_2" })], "stf_1", now);
    expect(board.upcoming.map((x) => x.id)).toEqual(["s5", "s2"]);
    expect(board.past.map((x) => x.id)).toEqual(["x", "old"]);
  });
});

describe("parent meeting requests (ptm_requests)", () => {
  const now = at("2026-11-27", "12:00");
  const r = (id: string, extra: Partial<PtmRequest> = {}): PtmRequest => ({ id, teacherId: "stf_1", status: "Requested", mode: "In-Person", requestedAt: "2026-11-20T10:00:00.000Z", ...extra });

  it("splits open requests, upcoming meetings and the past (a Scheduled one whose time is over is past)", () => {
    const rows = [
      r("new", { requestedAt: "2026-11-26T10:00:00.000Z" }), r("older"), r("other", { teacherId: "stf_2" }),
      r("later", { status: "Scheduled", startMs: at("2026-11-30", "15:00"), mins: 20 }),
      r("soon", { status: "Scheduled", startMs: at("2026-11-27", "11:50"), mins: 20 }),
      r("over", { status: "Scheduled", startMs: at("2026-11-27", "11:00"), mins: 20 }),
      r("dec", { status: "Declined" }), r("done", { status: "Completed", startMs: at("2026-11-25", "15:00") }),
    ];
    const b = requestBoard(rows, "stf_1", now);
    expect(b.requests.map((x) => x.id)).toEqual(["older", "new"]);
    expect(b.upcoming.map((x) => x.id)).toEqual(["soon", "later"]);
    expect(b.past.map((x) => x.id)).toEqual(["over", "done", "dec"]);
  });

  it("starts the form from the parent's mode, or from the scheduled time", () => {
    expect(scheduleFormOf(r("a", { mode: "Virtual" }), now, "R-1")).toEqual({ mode: "Virtual", date: "2026-11-28", time: "15:00", mins: 20, room: "R-1", link: "", note: "" });
    expect(scheduleFormOf(r("a", { status: "Scheduled", startMs: at("2026-12-01", "16:30"), mins: 45, room: "Hall", note: "Bring report" }), now))
      .toEqual({ mode: "In-Person", date: "2026-12-01", time: "16:30", mins: 45, room: "Hall", link: "", note: "Bring report" });
  });

  it("validates time, room, Meet link and note", () => {
    const f: ScheduleForm = { mode: "In-Person", date: "2026-11-28", time: "15:00", mins: 20, room: "", link: "", note: "" };
    expect(scheduleErrors(f, now)).toEqual({ room: "Enter where the parent should come" });
    expect(scheduleErrors({ ...f, room: "x".repeat(121) }, now)).toEqual({ room: "At most 120 characters" });
    expect(scheduleErrors({ ...f, room: "R-1", date: "2026-11-27", time: "11:00" }, now)).toEqual({ date: "Choose a future date and time" });
    expect(scheduleErrors({ ...f, room: "R-1", date: "" }, now)).toEqual({ date: "Choose a date and time" });
    expect(scheduleErrors({ ...f, room: "R-1", mins: 200, note: "x".repeat(501) }, now)).toEqual({ mins: "Use 5–120 minutes", note: "At most 500 characters" });
    expect(scheduleErrors({ ...f, mode: "Virtual" }, now)).toEqual({ link: "Paste the Google Meet link" });
    expect(scheduleErrors({ ...f, mode: "Virtual", link: "https://zoom.us/j/1" }, now)).toEqual({ link: "Use a Google Meet link like https://meet.google.com/abc-defg-hij" });
    expect(scheduleErrors({ ...f, mode: "Virtual", link: "meet.google.com/abc-defg-hij" }, now)).toEqual({});
  });

  it("writes exactly the keys the rules allow for each change", () => {
    const f: ScheduleForm = { mode: "Virtual", date: "2026-11-28", time: "15:00", mins: 30, room: "R-1", link: " meet.google.com/ABC-defg-hij ", note: " Hi " };
    const start = new Date(2026, 10, 28, 15, 0);
    expect(schedulePatch(f, "T")).toEqual({ status: "Scheduled", mode: "Virtual", start: start.toISOString(), startMs: start.getTime(), mins: 30, room: "",
      link: "https://meet.google.com/abc-defg-hij", note: "Hi", scheduledAt: "T" });
    expect(schedulePatch({ ...f, mode: "In-Person", room: " R-1 " }, "T")).toMatchObject({ mode: "In-Person", room: "R-1", link: "" });
    expect(declinePatch(" Busy ", "T")).toEqual({ status: "Declined", declineReason: "Busy", declinedAt: "T" });
    expect(completePatch("  ", "T")).toEqual({ status: "Completed", completedAt: "T" });
    expect(completePatch(" Fine ", "T")).toEqual({ status: "Completed", minutes: "Fine", completedAt: "T" });
    expect(reasonError("", "Why?")).toBe("Why?");
    expect(reasonError("x".repeat(501), "Why?")).toBe("At most 500 characters");
  });
});

describe("chat meetings", () => {
  it("keeps a meeting upcoming until an hour after its start", () => {
    const now = at("2026-11-27", "12:00");
    const rows = [
      { id: "a", teacherId: "stf_1", date: "2026-11-27", time: "11:30", status: "scheduled" },
      { id: "b", teacherId: "stf_1", date: "2026-11-27", time: "10:30", status: "scheduled" },
      { id: "c", teacherId: "stf_1", date: "2026-11-28", time: "10:30", status: "cancelled" },
      { id: "d", teacherId: "stf_2", date: "2026-11-28", time: "10:30", status: "scheduled" },
    ];
    const b = chatMeetingBoard(rows, "stf_1", now);
    expect(b.upcoming.map((m) => m.id)).toEqual(["a"]);
    expect(b.past.map((m) => m.id)).toEqual(["c", "b"]);
  });
});
