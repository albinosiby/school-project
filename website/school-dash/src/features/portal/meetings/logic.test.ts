import { describe, expect, it } from "vitest";
import {
  addMins, blankClassMeeting, bookingBoard, buildTeacherSlots, cancelReasonError, slotTaken, teacherCancelPatch, bookingState, canJoinBooking, chatMeetingBoard, classMeetingBoard, classMeetingErrors, classMeetingFields, fmtTime,
  formOf, soonLabel, spanLabel, type ClassMeeting, type PtmBooking, type PtmSlot,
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

describe("teacher slots and cancellations", () => {
  const when = (n: number) => new Date(n).toISOString();
  const form = { date: "2026-11-28", from: "15:00", count: "3", mins: "15", gap: "5", room: "R-1", link: "", inPerson: true, virtual: false };
  const now = new Date(2026, 10, 27, 12, 0).getTime();
  it("builds own slots with the office's ids and shape, refusing overlaps with own slots only", () => {
    const r = buildTeacherSlots(form, { staffId: "stf_1", teacher: "Anita", slots: [], now, when });
    expect("rows" in r && r.rows.map((x) => x.id)).toEqual(["pts_stf_1_202611281500", "pts_stf_1_202611281520", "pts_stf_1_202611281540"]);
    const at = new Date(2026, 10, 28, 15, 30).getTime();
    expect(buildTeacherSlots(form, { staffId: "stf_1", teacher: "Anita", slots: [{ id: "x", teacherId: "stf_2", startMs: at, mins: 20 }], now, when })).toHaveProperty("rows");
    expect(buildTeacherSlots(form, { staffId: "stf_1", teacher: "Anita", slots: [{ id: "x", teacherId: "stf_1", startMs: at, mins: 20 }], now, when }))
      .toEqual({ error: `You already have a slot around ${when(new Date(2026, 10, 28, 15, 20).getTime())}.` });
    expect(buildTeacherSlots({ ...form, inPerson: false }, { staffId: "stf_1", teacher: "Anita", slots: [], now, when })).toEqual({ error: "Offer at least one mode." });
  });
  it("needs a reason to cancel and writes only the cancellation fields", () => {
    expect(cancelReasonError("  ")).toBe("Tell the parent why the meeting is cancelled");
    expect(cancelReasonError("x".repeat(501))).toBe("At most 500 characters");
    expect(cancelReasonError("Exam duty")).toBe("");
    expect(teacherCancelPatch(" Exam duty ", "T")).toEqual({ status: "Cancelled", cancelledBy: "teacher", cancelReason: "Exam duty", cancelledAt: "T" });
  });
  it("a slot is taken only while its booking is Scheduled", () => {
    const b = (status: string) => [{ id: "s1", slotId: "s1", teacherId: "stf_1", status }];
    expect(slotTaken("s1", b("Scheduled"))).toBe(true);
    expect(slotTaken("s1", b("Cancelled"))).toBe(false);
    expect(slotTaken("s2", b("Scheduled"))).toBe(false);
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

  it("lists own bookings and the open future slots", () => {
    const slots: PtmSlot[] = [
      { id: "s1", teacherId: "stf_1", startMs: at("2026-11-27", "15:00"), booked: false },
      { id: "s2", teacherId: "stf_1", startMs: at("2026-11-27", "14:00"), booked: true },
      { id: "s3", teacherId: "stf_1", startMs: at("2026-11-27", "09:00") },
      { id: "s4", teacherId: "stf_2", startMs: at("2026-11-27", "15:00") },
      { id: "s5", teacherId: "stf_1", startMs: at("2026-11-27", "13:00") },
    ];
    const board = bookingBoard(slots, [b("s2", "14:00"), b("s5", "13:00"), b("old", "09:00"), b("x", "14:00", { status: "Cancelled" }), b("o", "14:00", { teacherId: "stf_2" })], "stf_1", now);
    expect(board.upcoming.map((x) => x.id)).toEqual(["s5", "s2"]);
    expect(board.past.map((x) => x.id)).toEqual(["x", "old"]);
    expect(board.open.map((x) => x.id)).toEqual(["s1"]);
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
