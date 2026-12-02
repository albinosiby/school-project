import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, dialog, field, getRow, renderUI, rowsOf, screen, seed, within, writes, writesTo } from "@/test/render";
import { MeetingsView } from "./MeetingsView";

const teacher = () => { authState.user = { id: "uid_t", email: "t@s.in", organizationName: "", schoolId: "sch_test", role: "teacher", staffId: "stf_1", staffRole: "teacher", name: "Anita" }; };
const ms = (d: string, t: string) => new Date(`${d}T${t}:00`).getTime();

const base = () => seed({
  staff: [{ id: "stf_1", name: "Anita Rao" }],
  classes: [{ id: "cls_10B", grade: "10", section: "B", classTeacherId: "stf_1", room: "R-204" }],
  assignments: [{ id: "asg_1", classId: "cls_10B", subject: "Mathematics", teacherId: "stf_1" }],
  students: [
    { id: "s1", name: "Aarav", classId: "cls_10B", roll: 1, status: "Active" }, { id: "s2", name: "Bina", classId: "cls_10B", roll: 2 },
    { id: "s3", name: "Gone", classId: "cls_10B", roll: 3, deleted: true },
  ],
  pm_meetings: [
    { id: "pm_1", teacherId: "stf_1", title: "Term 1 review", classId: "cls_10B", audience: "10-B • All Parents", category: "Academic Review", format: "Online Meeting",
      date: "2026-11-28", time: "16:00", mins: 60, venue: "Google Meet", link: "https://meet.google.com/abc-defg-hij",
      agenda: [{ title: "Marks", mins: 0 }, { title: "Attendance", mins: 0 }, { title: "Homework", mins: 0 }, { title: "Trips", mins: 0 }], status: "upcoming", invite: true },
    { id: "pm_2", teacherId: "stf_1", title: "Sports day", classId: "cls_10B", format: "In-Person Meeting", date: "2026-12-05", time: "09:00", venue: "Hall", status: "draft", agenda: [] },
    { id: "pm_3", teacherId: "stf_1", title: "Orientation", classId: "cls_10B", format: "In-Person Meeting", date: "2026-06-05", time: "09:00", venue: "Hall", status: "completed", summary: "All good" },
    { id: "pm_x", teacherId: "stf_2", title: "Not mine", classId: "cls_10B", date: "2026-11-29", time: "09:00", status: "upcoming" },
  ],
  ptm_requests: [
    { id: "ptr_uid_p1_1", studentId: "s1", classId: "cls_10B", studentName: "Aarav", teacherId: "stf_1", teacher: "Anita Rao", parentUid: "uid_p1", parentName: "Rahul",
      mode: "Virtual", agenda: "Maths progress", preferred: "Weekday after 3 pm", status: "Requested", requestedAt: "2026-11-25T10:00:00.000Z" },
    { id: "ptr_uid_p2_2", studentId: "s2", classId: "cls_10B", studentName: "Bina", teacherId: "stf_1", parentName: "Meera", mode: "In-Person", agenda: "Reading",
      status: "Scheduled", start: new Date(ms("2026-11-30", "15:00")).toISOString(), startMs: ms("2026-11-30", "15:00"), mins: 20, room: "R-204", link: "", note: "Bring the diary" },
    { id: "ptr_uid_p2_3", studentId: "s2", classId: "cls_10B", studentName: "Bina", teacherId: "stf_1", parentName: "Meera", mode: "Virtual", agenda: "Sports",
      status: "Declined", declineReason: "Discussed at PTM", requestedAt: "2026-11-10T10:00:00.000Z" },
    { id: "ptr_x", studentId: "s9", studentName: "Other", teacherId: "stf_2", status: "Requested", mode: "In-Person", agenda: "x" },
  ],
  ptm_bookings: [
    { id: "pts_stf_1_a", slotId: "pts_stf_1_a", teacherId: "stf_1", teacher: "Anita Rao", studentId: "s1", studentName: "Aarav", classId: "cls_10B", parentName: "Rahul",
      mode: "Virtual", agenda: "Maths progress", startMs: ms("2026-11-27", "14:00"), mins: 20, link: "https://meet.google.com/abc-defg-hij", status: "Scheduled" },
    { id: "pts_stf_1_z", slotId: "pts_stf_1_z", teacherId: "stf_1", studentName: "Bina", mode: "In-Person", startMs: ms("2026-11-20", "14:00"), mins: 20, status: "Cancelled", cancelledBy: "parent" },
  ],
  msg_threads: [{ id: "thr_s1_stf_1", studentId: "s1", classId: "cls_10B", studentName: "Aarav", parentUids: ["uid_p1"], guardian: "Rahul", teacherId: "stf_1", teacher: "Anita Rao" }],
  msg_meetings: [
    { id: "msm_1", threadId: "thr_s1_stf_1", studentId: "s1", studentName: "Aarav", parentUids: ["uid_p1"], guardian: "Rahul", teacherId: "stf_1", date: "2026-11-30", time: "17:00",
      link: "https://meet.google.com/abc-defg-hij", note: "Reading", status: "scheduled", createdAt: "2026-11-20T00:00:00.000Z" },
  ],
});

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 27, 12, 0)); teacher(); });
afterEach(() => vi.useRealTimers());

describe("Parent meetings", () => {
  it("shows the overview and the class meetings, with join, agenda and actions", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    expect(screen.getByLabelText("Overview")).toHaveTextContent("1Class meetings ahead1This week1Parent requests1Chat meetings ahead");
    const card = screen.getByRole("article", { name: "Meeting Term 1 review" });
    expect(card).toHaveTextContent("10-B parents • Academic Review");
    expect(card).toHaveTextContent("Tomorrow");
    expect(card).toHaveTextContent("28 Nov 2026 • 4:00 PM – 5:00 PM");
    expect(card).toHaveTextContent("Agenda • 4 points1.Marks2.Attendance3.HomeworkShow all 4 points");
    expect(within(card).getByRole("link", { name: "Join Google Meet" })).toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    await user.click(within(card).getByRole("button", { name: "Show all 4 points" }));
    expect(card).toHaveTextContent("4.Trips");
    expect(screen.queryByText("Not mine")).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Drafts/ }));
    expect(screen.getByRole("article", { name: "Meeting Sports day" })).toHaveTextContent("Draft");
    await user.click(screen.getByRole("tab", { name: /Completed/ }));
    expect(screen.getByRole("article", { name: "Meeting Orientation" })).toHaveTextContent("All good");
    expect(writes).toHaveLength(0);
  });

  it("schedules a class meeting with the app's pm_meetings fields", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("button", { name: "Schedule meeting" }));
    const d = dialog("Schedule meeting");
    expect(d).toHaveTextContent("Parents of 2 students in 10-B are invited");
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    expect(within(d).getByText("Enter a title")).toBeInTheDocument();
    expect(within(d).getByText("Add at least one agenda topic")).toBeInTheDocument();
    await user.type(field("Title", d), "Unit test briefing");
    expect(field("Venue", d)).toHaveValue("R-204");
    await user.click(within(d).getByRole("button", { name: "Online (Google Meet)" }));
    await user.type(field("Google Meet link", d), "meet.google.com/xyz-abcd-efg");
    await user.selectOptions(field("Category", d), "Exam Briefing");
    await user.type(screen.getByLabelText("Agenda point"), "Syllabus{Enter}");
    await user.type(screen.getByLabelText("Agenda point"), "Timetable");
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByText("Invitation sent to the parents of 2 students")).toBeInTheDocument();
    const row = rowsOf<Record<string, unknown>>("pm_meetings").find((m) => m.title === "Unit test briefing")!;
    expect(row).toEqual({
      id: expect.any(String), teacherId: "stf_1", title: "Unit test briefing", classId: "cls_10B", audience: "10-B • All Parents", category: "Exam Briefing", format: "Online Meeting",
      date: "2026-11-30", time: "10:00", mins: 60, venue: "Google Meet", link: "https://meet.google.com/xyz-abcd-efg",
      agenda: [{ title: "Syllabus", mins: 0, objective: "", resource: null }, { title: "Timetable", mins: 0, objective: "", resource: null }],
      total: 2, status: "upcoming", invite: true, whatsapp: false, rsvp: 0, target: 90, file: null, summary: "", startedAt: 0,
      updatedAt: expect.any(String), updatedBy: expect.any(String),
    });
  });

  it("saves a draft, marks a meeting completed with a summary and cancels one", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("button", { name: "Schedule meeting" }));
    let d = dialog("Schedule meeting");
    await user.type(field("Title", d), "Idea");
    await user.click(within(d).getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Draft saved")).toBeInTheDocument();
    expect(rowsOf<Record<string, unknown>>("pm_meetings").find((m) => m.title === "Idea")).toMatchObject({ status: "draft", agenda: [] });

    await user.click(screen.getByRole("tab", { name: /Upcoming/ }));
    const card = screen.getByRole("article", { name: "Meeting Term 1 review" });
    await user.click(within(card).getByRole("button", { name: "Mark completed" }));
    d = dialog("Mark as completed");
    await user.type(field("Summary", d), "Discussed marks");
    await user.click(within(d).getByRole("button", { name: "Mark completed" }));
    expect(getRow("pm_meetings", "pm_1")).toMatchObject({ status: "completed", summary: "Discussed marks" });

    await user.click(screen.getByRole("tab", { name: /Drafts/ }));
    await user.click(within(screen.getByRole("article", { name: "Meeting Sports day" })).getByRole("button", { name: "Delete" }));
    await user.click(within(dialog("Delete meeting?")).getByRole("button", { name: "Delete" }));
    expect(getRow("pm_meetings", "pm_2")).toBeUndefined();
  });

  it("edits an upcoming meeting in place", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(within(screen.getByRole("article", { name: "Meeting Term 1 review" })).getByRole("button", { name: "Edit" }));
    const d = dialog("Edit meeting");
    expect(field("Title", d)).toHaveValue("Term 1 review");
    expect(within(d).queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    await user.clear(field("Title", d)); await user.type(field("Title", d), "Term 1 results");
    await user.click(within(d).getByRole("button", { name: "Save changes" }));
    expect(getRow("pm_meetings", "pm_1")).toMatchObject({ title: "Term 1 results", status: "upcoming", invite: true, agenda: expect.arrayContaining([expect.objectContaining({ title: "Trips" })]) });
  });

  it("lists requests, upcoming and past meetings, and old slot bookings, with no slot publishing", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("tab", { name: /Parent requests/ }));
    const reqs = screen.getAllByRole("article", { name: "Request Aarav" });
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toHaveTextContent("Aarav · 10-B");
    expect(reqs[0]).toHaveTextContent("Requested by Rahul");
    expect(reqs[0]).toHaveTextContent("Prefers online (Google Meet)");
    expect(reqs[0]).toHaveTextContent("Weekday after 3 pm");
    expect(reqs[0]).toHaveTextContent("Agenda: Maths progress");
    expect(screen.queryByText("Other")).not.toBeInTheDocument();
    const up = screen.getAllByRole("article", { name: "Request Bina" })[0]!;
    expect(up).toHaveTextContent("Mon 30 Nov, 3:00 PM · 20 min");
    expect(up).toHaveTextContent("In person · R-204");
    expect(up).toHaveTextContent("Note: Bring the diary");
    expect(within(up).getByRole("button", { name: "Reschedule" })).toBeInTheDocument();
    expect(within(up).getByRole("button", { name: "Mark done" })).toBeInTheDocument();
    expect(screen.getByText("Past (1)")).toBeInTheDocument();
    expect(screen.getAllByRole("article", { name: "Request Bina" })[1]).toHaveTextContent("Declined · Discussed at PTM");
    expect(screen.getByText("Earlier slot bookings (2)")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Booking Bina" })).toHaveTextContent("Cancelled by the parent");
    expect(screen.queryByRole("button", { name: /Publish slots/ })).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("schedules a request online with a Meet link, writing only the allowed keys", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("tab", { name: /Parent requests/ }));
    await user.click(within(screen.getByRole("article", { name: "Request Aarav" })).getByRole("button", { name: "Schedule" }));
    const d = dialog("Schedule meeting");
    expect(within(d).getByRole("button", { name: "Online (Google Meet)" })).toHaveAttribute("aria-pressed", "true");
    expect(within(d).getByRole("link", { name: "Create a Meet" })).toHaveAttribute("href", "https://meet.google.com/new");
    expect(within(d).getByRole("link", { name: "Create a Meet" })).toHaveAttribute("target", "_blank");
    expect(field("Duration", d)).toHaveValue("20");
    await user.click(within(d).getByRole("button", { name: "Schedule" }));
    expect(d).toHaveTextContent("Paste the Google Meet link");
    await user.type(field("Google Meet link", d), "https://zoom.us/j/1");
    await user.click(within(d).getByRole("button", { name: "Schedule" }));
    expect(d).toHaveTextContent("Use a Google Meet link like https://meet.google.com/abc-defg-hij");
    expect(writes).toHaveLength(0);
    await user.clear(field("Google Meet link", d)); await user.type(field("Google Meet link", d), "meet.google.com/abc-defg-hij");
    await user.selectOptions(field("Duration", d), "30");
    await user.type(field("Note to the parent", d), "See you then");
    await user.click(within(d).getByRole("button", { name: "Schedule" }));
    expect(await screen.findByText("Meeting scheduled. The parent is told.")).toBeInTheDocument();
    const start = new Date(2026, 10, 28, 15, 0);
    expect(getRow("ptm_requests", "ptr_uid_p1_1")).toMatchObject({ status: "Scheduled", mode: "Virtual", start: start.toISOString(), startMs: start.getTime(), mins: 30,
      room: "", link: "https://meet.google.com/abc-defg-hij", note: "See you then", agenda: "Maths progress" });
    expect(Object.keys(writesTo("ptm_requests")[0]!.data!).sort()).toEqual(["link", "mins", "mode", "note", "room", "scheduledAt", "start", "startMs", "status", "updatedAt", "updatedBy"]);
  });

  it("reschedules in person, declines, cancels and marks done with reasons and notes", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("tab", { name: /Parent requests/ }));
    const up = () => screen.getAllByRole("article", { name: "Request Bina" })[0]!;
    await user.click(within(up()).getByRole("button", { name: "Reschedule" }));
    let d = dialog("Reschedule meeting");
    expect(field("Room", d)).toHaveValue("R-204");
    expect(field("Date", d)).toHaveValue("2026-11-30");
    await user.clear(field("Room", d));
    await user.click(within(d).getByRole("button", { name: "Save changes" }));
    expect(d).toHaveTextContent("Enter where the parent should come");
    await user.type(field("Room", d), "Staff room");
    await user.clear(field("Time", d)); await user.type(field("Time", d), "16:00");
    await user.click(within(d).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Meeting rescheduled. The parent is told.")).toBeInTheDocument();
    expect(getRow("ptm_requests", "ptr_uid_p2_2")).toMatchObject({ status: "Scheduled", mode: "In-Person", room: "Staff room", link: "", startMs: ms("2026-11-30", "16:00") });

    await user.click(within(screen.getByRole("article", { name: "Request Aarav" })).getByRole("button", { name: "Decline" }));
    d = dialog("Decline this request?");
    await user.click(within(d).getByRole("button", { name: "Decline request" }));
    expect(d).toHaveTextContent("Tell the parent why you are declining");
    await user.type(field("Reason for the parent", d), "Already discussed");
    await user.click(within(d).getByRole("button", { name: "Decline request" }));
    expect(getRow("ptm_requests", "ptr_uid_p1_1")).toMatchObject({ status: "Declined", declineReason: "Already discussed" });
    expect(Object.keys(writesTo("ptm_requests")[1]!.data!).sort()).toEqual(["declineReason", "declinedAt", "status", "updatedAt", "updatedBy"]);

    await user.click(within(up()).getByRole("button", { name: "Mark done" }));
    d = dialog("Mark meeting done");
    await user.type(field("Notes for the parent", d), "Read 20 minutes daily");
    await user.click(within(d).getByRole("button", { name: "Mark done" }));
    expect(getRow("ptm_requests", "ptr_uid_p2_2")).toMatchObject({ status: "Completed", minutes: "Read 20 minutes daily" });
    expect(Object.keys(writesTo("ptm_requests")[2]!.data!).sort()).toEqual(["completedAt", "minutes", "status", "updatedAt", "updatedBy"]);
  });

  it("cancels a scheduled meeting with a reason", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("tab", { name: /Parent requests/ }));
    await user.click(within(screen.getAllByRole("article", { name: "Request Bina" })[0]!).getByRole("button", { name: "Cancel" }));
    const d = dialog("Cancel this meeting?");
    await user.click(within(d).getByRole("button", { name: "Cancel meeting" }));
    expect(d).toHaveTextContent("Tell the parent why the meeting is cancelled");
    await user.type(field("Note to the parent", d), "Exam duty");
    await user.click(within(d).getByRole("button", { name: "Cancel meeting" }));
    expect(getRow("ptm_requests", "ptr_uid_p2_2")).toMatchObject({ status: "Cancelled", cancelledBy: "teacher", cancelReason: "Exam duty" });
    expect(Object.keys(writesTo("ptm_requests")[0]!.data!).sort()).toEqual(["cancelReason", "cancelledAt", "cancelledBy", "status", "updatedAt", "updatedBy"]);
  });

  it("still cancels an earlier slot booking with a note", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("tab", { name: /Parent requests/ }));
    await user.click(within(screen.getByRole("article", { name: "Booking Aarav" })).getByRole("button", { name: /Cancel meeting/ }));
    const d = dialog("Cancel this meeting?");
    await user.type(field("Note to the parent", d), "Exam duty at that time");
    await user.click(within(d).getByRole("button", { name: "Cancel meeting" }));
    expect(getRow("ptm_bookings", "pts_stf_1_a")).toMatchObject({ status: "Cancelled", cancelledBy: "teacher", cancelReason: "Exam duty at that time" });
    expect(Object.keys(writesTo("ptm_bookings")[0]!.data!).sort()).toEqual(["cancelReason", "cancelledAt", "cancelledBy", "status", "updatedAt", "updatedBy"]);
    expect(writesTo("ptm_slots")).toHaveLength(0);
  });

  it("schedules, reschedules and cancels chat meetings with a card in the thread", async () => {
    base();
    const { user } = renderUI(<MeetingsView />);
    await user.click(screen.getByRole("tab", { name: /Chat meetings/ }));
    const card = screen.getByRole("article", { name: "Chat meeting Aarav" });
    expect(card).toHaveTextContent("Rahul · Aarav");
    expect(card).toHaveTextContent("Mon 30 Nov 2026, 5:00 PM");
    expect(within(card).getByRole("link", { name: "Open chat" })).toHaveAttribute("href", "/me/messages?thread=thr_s1_stf_1");

    await user.click(within(card).getByRole("button", { name: "Reschedule" }));
    let d = dialog("Reschedule meeting");
    await user.clear(field("Time", d)); await user.type(field("Time", d), "18:00");
    await user.click(within(d).getByRole("button", { name: "Reschedule" }));
    expect(await screen.findByText("Meeting rescheduled")).toBeInTheDocument();
    expect(getRow("msg_meetings", "msm_1")).toMatchObject({ time: "18:00", status: "scheduled", reminders: {}, parentUids: ["uid_p1"] });
    expect(rowsOf<{ text: string; meeting?: { id: string; time: string } }>("msg_messages")[0]).toMatchObject({ text: "📅 Meeting rescheduled", threadId: "thr_s1_stf_1", meeting: { id: "msm_1", time: "18:00" } });

    await user.click(within(screen.getByRole("article", { name: "Chat meeting Aarav" })).getByRole("button", { name: "Cancel" }));
    await user.click(within(dialog("Cancel this meeting?")).getByRole("button", { name: "Cancel meeting" }));
    expect(getRow("msg_meetings", "msm_1")).toMatchObject({ status: "cancelled" });
    expect(rowsOf<{ text: string }>("msg_messages")[0]).toMatchObject({ text: "📅 Meeting cancelled" });

    await user.click(screen.getByRole("button", { name: "Schedule chat meeting" }));
    d = dialog("Schedule meeting");
    await user.selectOptions(field("Conversation", d), "thr_s1_stf_1");
    await user.type(field("Google Meet link", d), "https://meet.google.com/abc-defg-hij");
    await user.click(within(d).getByRole("button", { name: "Schedule" }));
    expect(await screen.findByText("Meeting scheduled")).toBeInTheDocument();
    expect(rowsOf<Record<string, unknown>>("msg_meetings").filter((m) => m.status === "scheduled")).toHaveLength(1);
  });

  it("tells non-teaching staff the page is for teachers", () => {
    authState.user = { ...authState.user!, role: "staff" };
    renderUI(<MeetingsView />);
    expect(screen.getByText("Only teachers hold parent meetings")).toBeInTheDocument();
  });
});
