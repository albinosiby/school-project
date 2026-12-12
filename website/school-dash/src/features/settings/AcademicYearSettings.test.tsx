import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, within } from "@testing-library/react";
import { AcademicYearSettings } from "./AcademicYearSettings";
import { AcademicCalendarSettings } from "./AcademicCalendarSettings";
import { workingDay } from "@/features/ops/classActivity";
import { ExamsAssignmentsSettings } from "./ExamsAssignmentsSettings";
import { SettingsPage } from "./SettingsPage";
import { calendarError, weeklyOffFromText, weeklyOffSummary, weeklyOffText, examKinds, gradeList, hierarchyError, quickSetups } from "./academicStructure";
import { field, getRow, renderUI, rowsOf, screen, seed, setUrl, writes } from "@/test/render";
import type { AssessmentPlan } from "@/features/exams/assessmentPlan";

const sem = { key: "semester_exam", name: "Semester exam", short: "SEM", count: 1 };
const int2 = { key: "internal_exam", name: "Internal exam", short: "INT", count: 2 };
const TE = { key: "term_exam", name: "Term exam", short: "TE", count: 1 };
const classes = ["LKG", "UKG", "1", "11", "12"].map((g) => ({ id: `cls_${g}A`, grade: g, section: "A" }));
const kg = { id: "pat_kindergarten", name: "Kindergarten", periodLabel: "Term", grades: ["LKG", "UKG"],
  periods: [{ id: "t1", name: "Term 1", exams: [TE] }, { id: "t2", name: "Term 2", exams: [TE] }, { id: "t3", name: "Term 3", exams: [TE] }] };
const senior = { id: "pat_senior", name: "Senior", periodLabel: "Semester", grades: ["11", "12"],
  periods: [{ id: "s1", name: "Semester 1", exams: [int2, sem] }, { id: "s2", name: "Semester 2", exams: [sem] }] };
const next = (user: { click: (el: Element) => Promise<void> }, to: string) => user.click(screen.getByRole("button", { name: `Next: ${to}` }));

describe("Academic Year: academic hierarchy", () => {
  it("starts with an example and a button to add one", async () => {
    seed({ classes });
    renderUI(<AcademicYearSettings academicYear="2026-27" />);
    expect(await screen.findByText("For example")).toBeInTheDocument();
    expect(screen.getByText("Secondary classes")).toBeInTheDocument();
    expect(screen.getAllByText(/→ Internal exam ×2, Term exam/)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Add academic hierarchy" })).toBeInTheDocument();
  });

  it("adds one in four steps: grades, semesters (no dates), exams as questions, a name", async () => {
    seed({ classes, set_academic_patterns: [kg] });
    const { user } = renderUI(<AcademicYearSettings academicYear="2026-27" />);
    expect(await screen.findByLabelText("Grades and their hierarchy")).toHaveTextContent("2 of 5 grades covered.Not set: Grade 1, Grade 11, Grade 12");
    await user.click(screen.getByRole("button", { name: "Add academic hierarchy for Grade 1, Grade 11, Grade 12" }));
    // 1 grades
    expect(screen.getByLabelText("Grade LKG")).toBeDisabled();
    await user.click(screen.getByLabelText("Grade 1"));
    await next(user, "Terms or semesters");
    // 2 semesters, 2 of them, no dates
    await user.click(screen.getByRole("radio", { name: "Semesters" }));
    expect(field("Semester 1 name")).toHaveValue("Semester 1");
    expect(screen.queryByLabelText(/start/i)).not.toBeInTheDocument();
    await next(user, "Exams");
    // 3 exams: internal exams? how many? a semester exam?
    const box = screen.getByRole("group", { name: "Exams in each semester" });
    await user.click(within(box).getByRole("radio", { name: "3" }));
    expect(box).toHaveTextContent("In each semester: Internal exam ×3, Semester exam");
    await user.click(within(box).getByRole("radiogroup", { name: "Internal exams" }).querySelector("[aria-checked=false]")!);
    expect(box).toHaveTextContent("In each semester: Semester exam");
    await next(user, "Name");
    await user.click(screen.getByRole("button", { name: "Save hierarchy" }));
    expect(screen.getByRole("alert").textContent).toBe("Name this hierarchy, e.g. Secondary classes");
    fireEvent.change(field("Name this hierarchy"), { target: { value: "Senior" } });
    expect(screen.getByLabelText("Summary")).toHaveTextContent("Semester 2 → Semester exam");
    expect(writes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Save hierarchy" }));
    expect(getRow("set_academic_patterns", "pat_senior")).toMatchObject({ name: "Senior", periodLabel: "Semester", grades: ["11", "12"],
      periods: [expect.objectContaining({ name: "Semester 1", exams: [sem] }), expect.objectContaining({ name: "Semester 2", exams: [sem] })] });
    expect(await screen.findByLabelText("Senior hierarchy")).toHaveTextContent(/2 semesters.*1Semester 1Dates not setSemester exam.*2Semester 2Dates not setSemester exam/);
  });

  it("allows one semester a year, and different exams per term", async () => {
    seed({ classes });
    const { user } = renderUI(<AcademicYearSettings academicYear="2026-27" />);
    await user.click(await screen.findByRole("button", { name: "Add academic hierarchy" }));
    await next(user, "Terms or semesters");
    await user.click(screen.getByRole("radio", { name: "3" }));
    await next(user, "Exams");
    await user.click(screen.getByLabelText("The same exams in every term"));
    const t3 = screen.getByRole("group", { name: "Exams in Term 3" });
    await user.click(within(t3).getByRole("button", { name: "Add another exam" }));
    const form = screen.getByRole("group", { name: "New exam in Term 3" });
    fireEvent.change(within(form).getByLabelText("Exam name"), { target: { value: "Model exam" } });
    await user.click(within(form).getByRole("button", { name: "Add exam" }));
    expect(t3).toHaveTextContent("In Term 3: Internal exam ×2, Model exam, Term exam");
    await next(user, "Name");
    fireEvent.change(field("Name this hierarchy"), { target: { value: "Whole school" } });
    await user.click(screen.getByRole("button", { name: "Save hierarchy" }));
    const saved = getRow("set_academic_patterns", "pat_whole_school") as { grades: string[]; periods: { exams: { key: string }[] }[] };
    expect(saved.grades).toEqual(["LKG", "UKG", "1", "11", "12"]);
    expect(saved.periods.map((p) => p.exams.map((e) => e.key))).toEqual([["internal_exam", "term_exam"], ["internal_exam", "term_exam"], ["internal_exam", "model_exam", "term_exam"]]);
  });

  it("will not go on without grades", async () => {
    seed({ classes, set_academic_patterns: [kg] });
    const { user } = renderUI(<AcademicYearSettings academicYear="2026-27" />);
    await user.click(await screen.findByRole("button", { name: /Add academic hierarchy for/ }));
    for (const g of ["1", "11", "12"]) await user.click(screen.getByLabelText(`Grade ${g}`));
    await next(user, "Terms or semesters");
    expect(screen.getByRole("alert").textContent).toBe("Tick the grades that follow this hierarchy");
  });

  it("edits and removes a hierarchy", async () => {
    seed({ classes, set_academic_patterns: [kg, senior] });
    const { user } = renderUI(<AcademicYearSettings academicYear="2026-27" />);
    await user.click(await screen.findByRole("button", { name: "Edit Kindergarten" }));
    await user.click(screen.getByRole("button", { name: /^2\s*Terms or semesters$/ }));
    await user.click(screen.getByRole("radio", { name: "1" }));
    expect(field("Term 1 name")).toHaveValue("Term");
    await user.click(screen.getByRole("button", { name: /^4\s*Name$/ }));
    await user.click(screen.getByRole("button", { name: "Save hierarchy" }));
    expect(getRow("set_academic_patterns", "pat_kindergarten")).toMatchObject({ periods: [{ id: "t1", name: "Term", exams: [TE] }] });
    await user.click(await screen.findByRole("button", { name: "Remove Senior" }));
    await user.click(screen.getByRole("button", { name: "Yes, remove Senior" }));
    expect(getRow("set_academic_patterns", "pat_senior")).toBeUndefined();
    expect(rowsOf("set_audit")).toHaveLength(0);
  });

  it("is the Academic Year tab of Settings and logs each save", async () => {
    setUrl("/settings?section=year");
    seed({ classes });
    const { user } = renderUI(<SettingsPage />);
    await user.click(await screen.findByRole("button", { name: "Add academic hierarchy" }));
    await next(user, "Terms or semesters"); await next(user, "Exams"); await next(user, "Name");
    fireEvent.change(field("Name this hierarchy"), { target: { value: "Whole school" } });
    await user.click(screen.getByRole("button", { name: "Save hierarchy" }));
    expect(await screen.findByLabelText("Whole school hierarchy")).toBeInTheDocument();
    expect(rowsOf("set_audit")).toEqual([expect.objectContaining({ action: "Saved academic hierarchy", detail: "Whole school" })]);
  });
});

describe("academic structure rules", () => {
  it("joins the same exam across terms, offers setups and lists grades", () => {
    expect(examKinds(senior.periods)).toEqual([
      { key: "internal_exam", name: "Internal exam", short: "INT", perPeriod: { s1: 2 } },
      { key: "semester_exam", name: "Semester exam", short: "SEM", perPeriod: { s1: 1, s2: 1 } }]);
    expect(quickSetups("Semester").map((q) => q.label)).toEqual(["Only a semester exam", "Internals + semester exam"]);
    const all = ["LKG", "UKG", "1", "11", "12"];
    expect(gradeList(all, all)).toBe("All grades");
    expect(gradeList(["UKG", "LKG", "1"], all)).toBe("Grades LKG – 1");
    expect(hierarchyError({ ...senior, id: "x", name: "Other", periodLabel: "Semester" }, [senior])).toBe("Grade 11 already follows Senior");
    expect(hierarchyError({ ...senior, periodLabel: "Semester", periods: [{ id: "a", name: "S1", exams: [] }] }, [])).toBe("S1: add at least one exam");
  });
});

describe("Exams & Assignments, by academic hierarchy", () => {
  it("lists every hierarchy with its exams, and configures a grade's exams from it", async () => {
    seed({ set_academic_patterns: [kg, senior], classes: [...classes.slice(0, 2), { id: "cls_11A", grade: "11", section: "A", subjects: ["Physics"] }, { id: "cls_12A", grade: "12", section: "A" }] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    const card = await screen.findByLabelText("Senior hierarchy");
    expect(card).toHaveTextContent("Grade 11, Grade 12");
    expect(card).toHaveTextContent("Semester 1 → Internal exam ×2, Semester exam");
    expect(card).toHaveTextContent("0 of 2 configured");
    expect(screen.getByLabelText("Kindergarten hierarchy")).toHaveTextContent("Term 1 → Term exam");
    await user.click(within(card).getByRole("button", { name: "Configure exams" }));
    expect(screen.getByRole("heading", { name: "Senior: configure exams" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Grade 11not set up", "Grade 12not set up"]);
    expect(within(screen.getByRole("group", { name: "Semester 1 exams" })).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Internal exam 1 exam", "Internal exam 2 exam", "Semester exam 1 exam"]);
    await user.click(screen.getByLabelText("Grade 11 sits Internal exam 2"));
    await user.click(screen.getByRole("button", { name: /^Save Grade 11 exams/ }));
    const plan = getRow("set_assessment_plans", "plan_11") as AssessmentPlan;
    expect(plan.exams.map((e) => [e.key, e.included])).toEqual([["internal_exam#1", true], ["internal_exam#2", false], ["semester_exam#1", true], ["semester_exam#2", true]]);
    const summary = await screen.findByLabelText("Grade 11 summary");
    expect(summary).toHaveTextContent("3 of 4 exams sat");
    await user.click(within(summary).getByRole("button", { name: "Show Grade 11 details" }));
    expect(summary).toHaveTextContent("Internal exam 2Not sat");
    expect(await screen.findByLabelText("Senior hierarchy")).toHaveTextContent("1 of 2 configured");
  });

  it("points grades without a hierarchy to the Academic Year", async () => {
    seed({ set_academic_patterns: [senior], classes: [{ id: "cls_1A", grade: "1", section: "A", subjects: ["English"] }] });
    renderUI(<ExamsAssignmentsSettings />);
    expect(await screen.findByRole("status")).toHaveTextContent("Grade 1 is in no academic hierarchy yet. Add it in Academic Year.");
  });
});

describe("Settings → Academic Calendar", () => {
  const year = { id: "academic_calendar", start: "2026-06-01", end: "2027-03-31" };
  // the calendar opens on today's month: fix today (only the date; timers stay real for user events)
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 6, 10, 9, 0)); });
  afterEach(() => { vi.useRealTimers(); });

  it("dates the semesters and each exam of a set of grades, and lays out the year", async () => {
    seed({ classes, set_academic_patterns: [kg, senior], set_config: [year] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    expect(screen.getByRole("tab", { name: /Terms & exams/ })).toHaveAttribute("aria-selected", "true");
    const before = await screen.findByLabelText("Senior calendar");
    expect(before).toHaveTextContent("Grades 11, 12 · 0 of 2 semesters and 0 of 4 exams dated");
    await user.click(within(before).getByRole("button", { name: "Senior academic calendar" }));
    const cal = screen.getByLabelText("Senior academic calendar", { selector: "section" });
    expect(cal).toHaveTextContent("For Grades 11, 12.");
    const set = (label: string, value: string) => fireEvent.change(within(cal).getByLabelText(label), { target: { value } });
    set("Semester 1 first day", "2026-06-01"); set("Semester 1 last day", "2026-10-31");
    set("Semester 2 first day", "2026-11-01"); set("Semester 2 last day", "2027-03-31");
    expect(within(cal).getByRole("group", { name: "Semester 1 dates" })).toHaveTextContent("22 weeks");
    const rows = within(within(cal).getByRole("group", { name: "Semester 1 exam dates" })).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.querySelector("td")?.textContent)).toEqual(["Internal exam 1", "Internal exam 2", "Semester exam 1"]);
    set("Internal exam 1 first day", "2026-07-15");
    set("Semester exam 1 first day", "2026-10-20"); set("Semester exam 1 last day", "2026-10-28");
    // working days only: Sunday 25 Oct is a weekly off
    expect(rows[2]).toHaveTextContent("8 days1 off not counted");
    expect(within(cal).getByRole("group", { name: "Semester 1 dates" })).toHaveTextContent("22 weeks · 132 working days");
    await user.click(within(cal).getByRole("button", { name: "Save dates" }));
    expect((getRow("set_academic_patterns", "pat_senior") as { calendar: unknown }).calendar).toEqual({
      periods: { s1: { start: "2026-06-01", end: "2026-10-31" }, s2: { start: "2026-11-01", end: "2027-03-31" } },
      exams: { "internal_exam#1": { start: "2026-07-15", end: "" }, "semester_exam#1": { start: "2026-10-20", end: "2026-10-28" } },
      holidays: [],
    });
    const card = await screen.findByLabelText("Senior calendar");
    expect(card).toHaveTextContent("2 of 2 semesters and 2 of 4 exams dated");
    // an exam's bar breaks on the weekly off inside it: Tue 20 – Sat 24 Oct, then Mon 26 – Wed 28 Oct
    await user.click(screen.getByRole("tab", { name: /Holidays/ })); // (any tab: the calendar stays above)
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: "Next month" }));
    const exam = document.querySelectorAll('[title="Semester exam 1 · Senior"]');
    expect([...exam].map((b) => b.textContent)).toEqual(["Semester exam 1· Senior", "… Semester exam 1· Senior"]);
    expect(screen.getByRole("button", { name: "25 Oct 2026: Weekly off" })).toBeInTheDocument();
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: "Previous month" }));
    await user.click(screen.getByRole("tab", { name: /Terms & exams/ }));
    expect(card).toHaveTextContent("Partly dated");
    expect(card).toHaveTextContent("Internal exam 1 · 15 Jul 2026");
    expect(card).toHaveTextContent("Internal exam 2 · no date");
    expect(within(card).getByRole("button", { name: "Senior academic calendar" })).toHaveTextContent("Edit dates");
    expect(within(screen.getByLabelText("Kindergarten calendar")).getByRole("button", { name: "Kindergarten academic calendar" })).toHaveTextContent("Set dates");
    // on the school's one calendar, opened on today's month (July 2026), each thing tagged with its hierarchy
    expect(screen.getByLabelText("In July 2026")).toHaveTextContent("Internal exam 115 Jul 2026 · Senior");
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("button", { name: "30 Aug 2026: Weekly off" })).toHaveTextContent("Off");
  });

  it("keeps every holiday in one list: for the whole school or one set of grades, shown on the calendar", async () => {
    const kgDated = { ...kg, calendar: { periods: { t1: { start: "2026-06-01", end: "2026-09-30" } }, exams: { "term_exam#1": { start: "2026-09-20", end: "" } }, holidays: [] } };
    const seniorDated = { ...senior, calendar: { periods: { s1: { start: "2026-06-01", end: "2026-10-31" } }, exams: {}, holidays: [{ id: "h1", name: "Study leave", start: "2027-02-20", end: "2027-02-28" }] } };
    seed({ classes, set_academic_patterns: [kgDated, seniorDated], set_config: [year] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    await user.click(await screen.findByRole("tab", { name: /Holidays/ }));
    const panel = screen.getByRole("tabpanel", { name: "Holidays" });
    expect(panel).toHaveTextContent("1 holiday · 9 days in all");
    expect(within(panel).getByLabelText("Study leave holiday")).toHaveTextContent("Senior");
    // a holiday of the whole school
    await user.click(within(panel).getByRole("button", { name: "Add holiday" }));
    let form = within(panel).getByLabelText("New holiday");
    fireEvent.change(within(form).getByLabelText("Holiday name"), { target: { value: "Independence Day" } });
    fireEvent.change(within(form).getByLabelText("First day"), { target: { value: "2026-08-15" } });
    expect(form).toHaveTextContent("1 day, for every grade.");
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    expect((getRow("set_config", "academic_calendar") as { holidays: unknown }).holidays).toEqual([expect.objectContaining({ name: "Independence Day", start: "2026-08-15", end: "" })]);
    // a holiday of Senior only: kept with its terms
    await user.click(await within(panel).findByRole("button", { name: "Add holiday" }));
    form = within(panel).getByLabelText("New holiday");
    fireEvent.change(within(form).getByLabelText("Holiday name"), { target: { value: " Onam vacation " } });
    fireEvent.change(within(form).getByLabelText("First day"), { target: { value: "2026-08-24" } });
    fireEvent.change(within(form).getByLabelText(/^Last day/), { target: { value: "2026-09-01" } });
    await user.selectOptions(within(form).getByLabelText("For"), "pat_senior");
    expect(form).toHaveTextContent("9 days, for Senior only.");
    await user.click(within(form).getByRole("button", { name: "Add holiday" }));
    const seniorRow = getRow("set_academic_patterns", "pat_senior") as { calendar: { periods: unknown; holidays: unknown[] } };
    expect(seniorRow.calendar.periods).toEqual({ s1: { start: "2026-06-01", end: "2026-10-31" } });
    expect(seniorRow.calendar.holidays).toEqual([expect.objectContaining({ name: "Study leave" }), expect.objectContaining({ name: "Onam vacation", start: "2026-08-24", end: "2026-09-01" })]);
    // listed month by month
    await within(panel).findByLabelText("Onam vacation holiday");
    expect(panel).toHaveTextContent(/August 2026.*Independence Day.*Whole school.*Onam vacation.*9 days.*Senior.*February 2027.*Study leave/);
    // change one: move Independence Day to the 16th
    await user.click(within(panel).getByRole("button", { name: "Change Independence Day" }));
    fireEvent.change(within(within(panel).getByLabelText("Change holiday")).getByLabelText("First day"), { target: { value: "2026-08-16" } });
    await user.click(within(panel).getByRole("button", { name: "Save holiday" }));
    expect((getRow("set_config", "academic_calendar") as { holidays: { start: string }[] }).holidays).toEqual([expect.objectContaining({ name: "Independence Day", start: "2026-08-16" })]);
    // remove one, after asking
    await user.click(await within(panel).findByRole("button", { name: "Remove Study leave" }));
    await user.click(within(panel).getByRole("button", { name: "Yes, remove" }));
    expect((getRow("set_academic_patterns", "pat_senior") as { calendar: { holidays: { name: string }[] } }).calendar.holidays.map((h) => h.name)).toEqual(["Onam vacation"]);
    // the calendar: a plain month, opened on today's month, labels on the days
    const cal = screen.getByLabelText("Whole school");
    expect(within(cal).getByRole("heading", { name: "July 2026" })).toBeInTheDocument();
    await user.click(within(cal).getByRole("button", { name: "Next month" }));
    expect(within(cal).getByRole("button", { name: "16 Aug 2026: Weekly off, Independence Day · All grades" })).toBeInTheDocument();
    // a holiday is a bar from its first day to its last, across the weekly off inside it (Sunday 30 Aug)
    expect(within(cal).getByRole("button", { name: "26 Aug 2026: Onam vacation · Senior" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "30 Aug 2026: Weekly off, Onam vacation · Senior" })).toBeInTheDocument();
    const onam = cal.querySelectorAll('[title="Onam vacation · Senior"]');
    expect([...onam].map((b) => b.textContent)).toEqual(["Onam vacation· Senior", "… Onam vacation· Senior"]); // Mon 24 – Sun 30, then Mon 31
    expect(within(cal).getByLabelText("In August 2026")).toHaveTextContent("Onam vacation24 Aug 2026 – 01 Sept 2026 · Senior");
    // a term shows only where it begins and ends; an exam on its day
    await user.click(within(cal).getByRole("button", { name: "Next month" }));
    expect(within(cal).getByRole("button", { name: "01 Sept 2026: Onam vacation · Senior" })).toBeInTheDocument();
    // a one-day exam set on a weekly off still shows
    expect(within(cal).getByRole("button", { name: "20 Sept 2026: Weekly off, Term exam 1 · Kindergarten" })).toBeInTheDocument();
    expect(cal.querySelector('[title="Term exam 1 · Kindergarten"]')).toHaveTextContent("Term exam 1");
    expect(within(cal).getByRole("button", { name: "30 Sept 2026: Term 1 ends · Kindergarten" })).toBeInTheDocument();
    // tap a day: only that day is listed
    await user.click(within(cal).getByRole("button", { name: /^20 Sept 2026/ }));
    expect(within(cal).getByLabelText("On 20 Sept 2026")).toHaveTextContent("Term exam 1");
    expect(within(cal).getByLabelText("On 20 Sept 2026")).not.toHaveTextContent("Term 1 ends");
    // the academic year's first day, and months before it
    for (let i = 0; i < 3; i++) await user.click(within(cal).getByRole("button", { name: "Previous month" }));
    expect(within(cal).getByRole("button", { name: "01 Jun 2026: Academic year begins, Term 1 begins · Kindergarten, Semester 1 begins · Senior" })).toBeInTheDocument();
    await user.click(within(cal).getByRole("button", { name: "Previous month" }));
    expect(within(cal).getByLabelText("In May 2026")).toHaveTextContent("Nothing this month.");
    // one hierarchy: its own dates and the school holidays, not another's
    await user.selectOptions(screen.getByLabelText("Show the calendar of"), "pat_kindergarten");
    const kgCal = screen.getByLabelText("Kindergarten");
    await user.click(within(kgCal).getByRole("button", { name: "Next month" }));
    expect(within(kgCal).getByLabelText("In August 2026")).toHaveTextContent("Independence Day");
    expect(within(kgCal).getByLabelText("In August 2026")).not.toHaveTextContent("Onam vacation");
    for (let i = 0; i < 7; i++) await user.click(within(kgCal).getByRole("button", { name: "Next month" }));
    expect(within(kgCal).getByRole("button", { name: "31 Mar 2027: Academic year ends" })).toBeInTheDocument();
  });

  it("greys out the weekly offs of the school's working week", async () => {
    seed({ classes, set_academic_patterns: [senior], set_config: [year, { id: "regional", workingWeek: "Mon – Sat (2nd & 4th Saturday Off)" }] });
    renderUI(<AcademicCalendarSettings />);
    const cal = await screen.findByLabelText("Whole school");
    expect(cal).toHaveTextContent("Off on the 2nd & 4th Saturday and every Sunday");
    expect(within(cal).getByRole("button", { name: "04 Jul 2026" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "11 Jul 2026: Weekly off" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "12 Jul 2026: Weekly off" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "25 Jul 2026: Weekly off" })).toBeInTheDocument();
    expect(within(cal).getByLabelText("In July 2026")).toHaveTextContent("6 weekly off days this month.");
  });

  it("sets the working days of the school: Wednesday off every week, the 3rd Saturday off", async () => {
    seed({ classes, set_academic_patterns: [senior], set_config: [year] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    await user.click(await screen.findByRole("tab", { name: /Working days/ }));
    const days = screen.getByLabelText("Working days of the whole school");
    expect(within(days).getByRole("radio", { name: "Sunday: off every week" })).toHaveAttribute("aria-checked", "true");
    expect(within(days).getByRole("radio", { name: "Monday: working day" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(days).getByRole("radio", { name: "Wednesday: off every week" }));
    await user.click(within(days).getByRole("radio", { name: "Saturday: off on some weeks" }));
    // "some weeks" starts as the 2nd & 4th; make it the 3rd only
    expect(within(days).getByRole("button", { name: "2nd Saturday off" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(days).getByRole("button", { name: "2nd Saturday off" }));
    await user.click(within(days).getByRole("button", { name: "4th Saturday off" }));
    expect(days).toHaveTextContent("Pick weeks");
    await user.click(within(days).getByRole("button", { name: "3rd Saturday off" }));
    expect(days).toHaveTextContent("3rd off");
    expect(screen.getByText("Off on every Wednesday, the 3rd Saturday and every Sunday.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save working days" }));
    expect((getRow("set_config", "academic_calendar") as { weeklyOff: unknown }).weeklyOff).toEqual({ "0": "all", "3": "all", "6": [3] });
    expect(getRow("set_config", "regional")).toMatchObject({ workingWeek: "Mon, Tue, Thu, Fri, Sat (3rd Saturday Off)" });
    const cal = screen.getByLabelText("Whole school");
    expect(within(cal).getByRole("button", { name: "01 Jul 2026: Weekly off" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "18 Jul 2026: Weekly off" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "11 Jul 2026" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Working days/ })).toHaveTextContent("5 a week");
  });

  it("gives a set of grades its own working days, shown on the whole-school calendar", async () => {
    seed({ classes, set_academic_patterns: [kg, senior], set_config: [year] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    // the calendar's "Change" opens the working days
    await user.click(await screen.findByRole("button", { name: "Change" }));
    expect(screen.getByRole("tab", { name: /Working days/ })).toHaveAttribute("aria-selected", "true");
    const row = screen.getByLabelText("Senior working days");
    expect(row).toHaveTextContent("Off on every Sunday (as the whole school).");
    await user.selectOptions(within(row).getByLabelText("Senior follows"), "own");
    await user.click(within(row).getByRole("radio", { name: "Saturday: off on some weeks" }));
    await user.click(within(row).getByRole("button", { name: "Save Senior working days" }));
    expect((getRow("set_academic_patterns", "pat_senior") as { weeklyOff: unknown }).weeklyOff).toEqual({ "0": "all", "6": [2, 4] });
    expect(getRow("set_academic_patterns", "pat_kindergarten")).not.toHaveProperty("weeklyOff");
    const cal = screen.getByLabelText("Whole school");
    expect(within(cal).getByRole("button", { name: "11 Jul 2026: Off for Senior" })).toHaveTextContent("Off for Senior");
    await user.selectOptions(screen.getByLabelText("Show the calendar of"), "pat_senior");
    expect(within(screen.getByLabelText("Senior")).getByRole("button", { name: "11 Jul 2026: Weekly off" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Show the calendar of"), "pat_kindergarten");
    expect(within(screen.getByLabelText("Kindergarten")).getByRole("button", { name: "11 Jul 2026" })).toBeInTheDocument();
  });

  it("marks the days some grades work while the school is off, in one label, but not on a holiday", async () => {
    const own = { "0": "all" };
    const fest = { id: "h1", name: "Founders' week", start: "2026-07-20", end: "2026-07-26" };
    seed({ classes, set_academic_patterns: [{ ...kg, weeklyOff: own }, { ...senior, weeklyOff: own }],
      set_config: [{ ...year, weeklyOff: { "0": "all", "6": [2, 4] }, holidays: [fest] }] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    const cal = await screen.findByLabelText("Whole school");
    expect(within(cal).getByRole("button", { name: "11 Jul 2026: Weekly off, Working for Kindergarten & Senior" })).toHaveTextContent("Working for Kindergarten & Senior");
    // 25 Jul, the 4th Saturday, falls in a school holiday: nobody works
    expect(within(cal).getByRole("button", { name: "25 Jul 2026: Weekly off, Founders' week · All grades" })).not.toHaveTextContent("Working");
    expect(within(cal).getByText("Working for some grades")).toBeInTheDocument();
    // the month's list names those days; tapping one says who works
    expect(within(cal).getByLabelText("In July 2026")).toHaveTextContent("11 Jul 2026: Working for Kindergarten & Senior");
    await user.click(within(within(cal).getByLabelText("In July 2026")).getByRole("button", { name: "11 Jul 2026" }));
    expect(within(cal).getByLabelText("On 11 Jul 2026")).toHaveTextContent("Weekly off for the schoolWorking for Kindergarten & Senior");
    expect(within(cal).getByLabelText("On 11 Jul 2026")).not.toHaveTextContent("Nothing on this day");
  });

  it("runs an exam's bar across a Saturday its grades work, though the school is off", async () => {
    const seniorExam = { ...senior, weeklyOff: { "0": "all" }, calendar: { periods: {}, exams: { "internal_exam#1": { start: "2026-07-10", end: "2026-07-13" } }, holidays: [] } };
    seed({ classes, set_academic_patterns: [kg, seniorExam], set_config: [{ ...year, weeklyOff: { "0": "all", "6": "all" } }] });
    renderUI(<AcademicCalendarSettings />);
    const cal = await screen.findByLabelText("Whole school");
    // Fri 10 – Sat 11 in one bar (Senior works Saturdays), a break on Sunday, then Mon 13
    const bars = [...cal.querySelectorAll<HTMLElement>('[title="Internal exam 1 · Senior"]')];
    expect(bars.map((b) => b.textContent)).toEqual(["Internal exam 1· Senior", "… Internal exam 1· Senior"]);
    expect(bars[0]!.style.width).toContain("28.57"); // two of seven days
    expect(within(cal).getByRole("button", { name: "11 Jul 2026: Weekly off, Working for Senior, Internal exam 1 · Senior" })).toBeInTheDocument();
    expect(within(cal).getByRole("button", { name: "12 Jul 2026: Weekly off" })).toBeInTheDocument();
  });

  it("reads and writes the working week as text", () => {
    expect(weeklyOffFromText("Mon – Sat (2nd & 4th Saturday Off)", workingDay)).toEqual({ "0": "all", "6": [2, 4] });
    expect(weeklyOffFromText("Mon – Fri", workingDay)).toEqual({ "0": "all", "6": "all" });
    expect(weeklyOffText({ "0": "all", "6": [2, 4] })).toBe("Mon – Sat (2nd & 4th Saturday Off)");
    expect(weeklyOffText({ "0": "all", "3": "all" })).toBe("Mon, Tue, Thu, Fri, Sat");
    expect(weeklyOffSummary({})).toBe("Every day is a working day");
  });

  it("refuses an exam outside its semester and writes nothing", async () => {
    seed({ classes, set_academic_patterns: [senior], set_config: [year] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    await user.click(await screen.findByRole("button", { name: "Senior academic calendar" }));
    fireEvent.change(screen.getByLabelText("Semester 1 first day"), { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getByLabelText("Semester 1 last day"), { target: { value: "2026-10-31" } });
    fireEvent.change(screen.getByLabelText("Internal exam 2 first day"), { target: { value: "2026-11-05" } });
    await user.click(screen.getByRole("button", { name: "Save dates" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Internal exam 2 must fall within Semester 1");
    expect(writes).toHaveLength(0);
  });

  it("checks the calendar's dates", () => {
    const h = { periodLabel: "Semester" as const, periods: senior.periods };
    const ok = { periods: { s1: { start: "2026-06-01", end: "2026-10-31" } }, exams: {}, holidays: [] };
    expect(calendarError(h, ok, year)).toBe("");
    expect(calendarError(h, { ...ok, periods: { s1: { start: "2026-06-01", end: "" } } }, year)).toBe("Semester 1: set both its first and last day");
    expect(calendarError(h, { ...ok, periods: { ...ok.periods, s2: { start: "2026-10-15", end: "2027-03-01" } } }, year)).toBe("Semester 2 must start after Semester 1 ends");
    expect(calendarError(h, { ...ok, periods: { s1: { start: "2026-05-01", end: "2026-10-31" } } }, year)).toBe("Semester 1 must fall within the academic year");
    expect(calendarError(h, { ...ok, holidays: [{ id: "x", name: " ", start: "2026-08-01", end: "" }] }, year)).toBe("Every holiday needs a name");
    expect(calendarError(h, { ...ok, holidays: [{ id: "x", name: "Diwali", start: "2026-11-10", end: "2026-11-08" }] }, year)).toBe("Diwali: the last day is before the first");
  });
});
