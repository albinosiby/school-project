import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView";
import { DashboardView } from "./DashboardView";
import { dialog, renderUI, screen, seed, within, writesTo } from "@/test/render";

// Mon – Sat school; the year, one set of grades with two terms, a term exam in each, a school holiday
const year = { id: "academic_calendar", start: "2026-06-01", end: "2027-03-31", holidays: [{ id: "h1", name: "Onam break", start: "2026-08-24", end: "2026-08-28" }],
  weeklyOff: { "0": "all" } };
const senior = { id: "pat_senior", name: "Senior", periodLabel: "Term", grades: ["9", "10"],
  periods: [{ id: "t1", name: "Term 1", exams: [{ key: "term_exam", name: "Term exam", short: "TE", count: 1 }] }, { id: "t2", name: "Term 2", exams: [{ key: "term_exam", name: "Term exam", short: "TE", count: 1 }] }],
  calendar: { periods: { t1: { start: "2026-06-01", end: "2026-10-15" }, t2: { start: "2026-10-20", end: "2027-03-31" } },
    exams: { "term_exam#1": { start: "2026-08-10", end: "2026-08-14" }, "term_exam#2": { start: "2027-03-01", end: "2027-03-10" } }, holidays: [] } };
const event = (id: string, title: string, start: string, more = {}) => ({ id, title, category: "ptm", start, end: start, startTime: "10:00", endTime: "12:00", venue: "Main hall", term: "Term 1",
  status: "published", instructional: false, grades: [], notifyApp: false, notifyWhatsapp: false, lead: "", desc: "", ...more });
const data = { set_config: [year], set_academic_patterns: [senior], calendar_events: [event("e1", "Parent meeting", "2026-08-08"), event("e2", "Sports day", "2026-08-20", { status: "draft" }), event("e0", "Orientation", "2026-06-02")] };

// the calendar opens on today's month: fix today (only the date; timers stay real for user events)
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 7, 3, 9, 0)); });
afterEach(() => { vi.useRealTimers(); });

describe("Academic Calendar page", () => {
  it("shows the year set in Settings: dates, running term, working days, next holiday and exam", async () => {
    seed(data);
    renderUI(<CalendarView />);
    const y = within(await screen.findByRole("region", { name: "Academic year" }));
    expect(y.getByText("Year").parentElement).toHaveTextContent(/1 Jun 2026.*31 Mar 2027/);
    expect(y.getByText("Now").parentElement).toHaveTextContent("Term 1");
    // 1 Jun to 3 Aug 2026, Sundays off: 55 working days so far
    expect(y.getByText("Working days").parentElement).toHaveTextContent(/^Working days55 of \d+ done/);
    expect(y.getByText("Next holiday").parentElement).toHaveTextContent("Onam break");
    expect(y.getByText("Next exam").parentElement).toHaveTextContent("Term exam 1");
    expect(y.getByRole("link", { name: /Change the year's dates in Settings/ })).toHaveAttribute("href", "/settings?section=calendar");
  });

  it("lays the month out with the exam, the holiday and the published events; drafts stay off it", async () => {
    seed(data);
    renderUI(<CalendarView />);
    const month = within(await screen.findByRole("region", { name: "August 2026" }));
    expect(month.getByRole("button", { name: /^10 Aug 2026: Term exam 1/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^25 Aug 2026: Onam break/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^08 Aug 2026: Parent meeting/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^20 Aug 2026$/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^09 Aug 2026: Weekly off/ })).toBeInTheDocument();
  });

  it("shows the class meetings and live classes teachers schedule; drafts and cancelled ones stay off", async () => {
    seed({ ...data, classes: [{ id: "cls_9A", grade: "9", section: "A" }],
      pm_meetings: [
        { id: "m1", teacherId: "stf_1", title: "Paper show", classId: "cls_9A", category: "Academic Review", date: "2026-08-17", time: "15:30", status: "upcoming" },
        { id: "m2", teacherId: "stf_1", title: "Draft meeting", classId: "cls_9A", date: "2026-08-18", time: "10:00", status: "draft" },
        { id: "m3", teacherId: "stf_1", title: "Dropped meeting", classId: "cls_9A", date: "2026-08-19", time: "10:00", status: "upcoming", deleted: true },
      ],
      live_classes: [
        { id: "l1", title: "Revision class", subject: "Maths", classId: "cls_9A", teacherId: "stf_1", date: "2026-08-21", time: "18:00", mins: 40, status: "scheduled" },
        { id: "l2", title: "Cancelled class", subject: "Maths", classId: "cls_9A", teacherId: "stf_1", date: "2026-08-22", time: "18:00", mins: 40, status: "cancelled" },
      ] });
    const { user } = renderUI(<CalendarView />);
    const month = within(await screen.findByRole("region", { name: "August 2026" }));
    const day = month.getByRole("button", { name: /^17 Aug 2026: Paper show · 9-A · 3:30 PM/ });
    expect(month.getByRole("button", { name: /^21 Aug 2026: Revision class · 9-A · 6:00 PM/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^18 Aug 2026$/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^19 Aug 2026$/ })).toBeInTheDocument();
    expect(month.getByRole("button", { name: /^22 Aug 2026$/ })).toBeInTheDocument();
    expect(month.getByText("Meeting")).toBeInTheDocument();
    expect(month.getByText("Live class")).toBeInTheDocument();
    await user.click(day);
    expect(within(screen.getByRole("complementary", { name: "On 17 Aug 2026" })).getByText("Paper show")).toBeInTheDocument();
  });

  it("lists the events added by hand, upcoming first, and publishes a draft", async () => {
    seed(data);
    const { user } = renderUI(<CalendarView />);
    const ev = within(await screen.findByRole("region", { name: "School events" }));
    expect(ev.getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("Parent meeting"), expect.stringContaining("Sports day")]);
    await user.click(ev.getByRole("button", { name: /Sports day/ }));
    await user.click(within(dialog("Sports day")).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Event published to the calendar")).toBeInTheDocument();
    expect(writesTo("calendar_events")[0]!.data).toMatchObject({ status: "published" });
    await user.click(within(dialog("Sports day")).getAllByRole("button", { name: "Close" }).at(-1)!);
    await user.click(ev.getByRole("tab", { name: "Earlier (1)" }));
    expect(ev.getByRole("button", { name: /Orientation/ })).toBeInTheDocument();
  });

  it("says where to set the year when nothing is set", async () => {
    renderUI(<CalendarView />);
    const y = within(await screen.findByRole("region", { name: "Academic year" }));
    expect(y.getByText(/The academic year has no dates yet, so the calendar is empty/)).toBeInTheDocument();
    expect(y.getByRole("link", { name: "Set the academic year" })).toHaveAttribute("href", "/settings?section=year");
  });
});

describe("Dashboard: academic calendar block", () => {
  it("shows the year, the running term and what is coming up from Settings and the events", async () => {
    seed(data);
    const { user } = renderUI(<DashboardView />);
    const c = within(screen.getByRole("region", { name: "Academic calendar" }));
    expect(await c.findByText(/1 Aug 2026|1 Jun 2026/)).toBeInTheDocument();
    expect(c.getByText(/· Term 1$/)).toBeInTheDocument();
    const coming = c.getAllByRole("link").map((a) => a.textContent).filter((t) => !/^Open/.test(t ?? ""));
    expect(coming).toEqual([expect.stringContaining("Parent meeting"), expect.stringContaining("Term exam 1"), expect.stringContaining("Onam break"), expect.stringContaining("Term 2 begins"), expect.stringContaining("Term exam 2")]);
    expect(c.queryByText("Sports day")).not.toBeInTheDocument();
  });

  it("lists a scheduled class meeting among what is coming up", async () => {
    seed({ ...data, classes: [{ id: "cls_9A", grade: "9", section: "A" }], pm_meetings: [{ id: "m1", teacherId: "stf_1", title: "Paper show", classId: "cls_9A", date: "2026-08-05", time: "15:30", status: "upcoming" }] });
    const { user } = renderUI(<DashboardView />);
    const c = within(screen.getByRole("region", { name: "Academic calendar" }));
    const first = (await c.findAllByRole("link")).filter((a) => !/^Open/.test(a.textContent ?? ""))[0]!;
    expect(first).toHaveTextContent("Paper show");
    expect(first).toHaveTextContent("Meeting · 9-A · 3:30 PM");
    await user.click(c.getByRole("button", { name: /^25 Aug 2026: Onam break/ }));
    expect(c.getByText("On 25 Aug 2026")).toBeInTheDocument();
    expect(c.getAllByRole("link").filter((a) => !/^Open/.test(a.textContent ?? ""))).toHaveLength(1);
  });
});
