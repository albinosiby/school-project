import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { CycleForm } from "./CycleForm";
import { ExamsPage } from "./ExamsPage";
import { ExamTimetablePage } from "./ExamTimetablePage";
import { examAction } from "./examService";
import { offDayOf, spreadPapers, workingDates, yearExams } from "./examFromCalendar";
import { newAssessment } from "./examSetup";
import type { Cycle } from "./types";
import type { AcademicHierarchy } from "@/features/settings/academicStructure";
import { field, getRow, renderUI, rowsOf, screen, seed, setUrl, within } from "@/test/render";

vi.mock("./examService", () => ({ examAction: vi.fn(async () => ({ ok: true })) }));
beforeEach(() => { vi.mocked(examAction).mockClear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-07-10T10:00:00Z")); });
afterEach(() => vi.useRealTimers());

const INT = { key: "internal_exam", name: "Internal exam", short: "INT", count: 2 };
const SEM = { key: "semester_exam", name: "Semester exam", short: "SEM", count: 1 };
const senior = { id: "pat_senior", name: "Senior", periodLabel: "Semester", grades: ["11", "12"],
  periods: [{ id: "s1", name: "Semester 1", exams: [INT, SEM] }, { id: "s2", name: "Semester 2", exams: [SEM] }],
  calendar: { periods: { s1: { start: "2026-06-01", end: "2026-10-31" } }, holidays: [{ id: "h1", name: "Founders' day", start: "2026-07-21", end: "" }],
    exams: { "internal_exam#1": { start: "2026-07-17", end: "2026-07-22" }, "internal_exam#2": { start: "2026-06-10", end: "2026-06-12" } } } };
const classes = [{ id: "cls_11A", grade: "11", section: "A", subjects: ["Physics", "English"] }, { id: "cls_12A", grade: "12", section: "A", subjects: ["Physics"] }];
const paper = [{ key: "a", name: "Section A", questions: 10, marks: 1, attempt: 10 }, { key: "b", name: "Section B", questions: 6, marks: 5, attempt: 4 }];
// grade 11 sits Internal exam 1 out of 30 (Physics with a marking scheme, English left out); grade 12 does not sit it
const plans = [
  { id: "plan_11", exams: [{ key: "internal_exam#1", included: true, maxMarks: 30, subjects: { Physics: { included: true, maxMarks: 30, passMarks: 12, paper }, English: { included: false, maxMarks: 30, passMarks: 10, paper: [] } } }] },
  { id: "plan_12", exams: [{ key: "internal_exam#1", included: false, maxMarks: 30, subjects: {} }] },
];
const year = { id: "academic_calendar", start: "2026-06-01", end: "2027-03-31" };
const base = { classes, set_academic_patterns: [senior], set_assessment_plans: plans, set_config: [year], school: [{ id: "calendar" }, { id: "school", academicYear: "2026-27" }],
  students: [{ id: "s1", name: "Asha", grade: "11", section: "A", classId: "cls_11A", grn: "G1", status: "Active", roll: 1 }],
  staff: [{ id: "t1", name: "Teacher One", department: "Science", status: "Active" }], assignments: [{ id: "a1", classId: "cls_11A", subject: "Physics", teacherId: "t1" }] };

describe("Exams of the year", () => {
  it("lists every planned exam, soonest first, with its state and its exam cycle", () => {
    const cycles = [{ id: "c1", hierarchyId: "pat_senior", sittingKey: "internal_exam#2", stage: "published" }] as Cycle[];
    const rows = yearExams([senior as unknown as AcademicHierarchy], cycles, "2026-07-10");
    expect(rows.map((e) => [e.sitting.name, e.state, e.daysAway, e.cycle?.id])).toEqual([
      ["Internal exam 2", "over", null, "c1"], ["Internal exam 1", "upcoming", 7, undefined],
      ["Semester exam 1", "undated", null, undefined], ["Semester exam 2", "undated", null, undefined]]);
  });

  it("lays papers on the working days only: not on weekly offs or holidays", () => {
    const isOff = offDayOf(senior as unknown as AcademicHierarchy, { "0": "all" }, []);
    // Fri 17, Sat 18, (Sun 19 off), Mon 20, (Tue 21 holiday), Wed 22
    expect(workingDates({ start: "2026-07-17", end: "2026-07-22" }, isOff)).toEqual(["2026-07-17", "2026-07-18", "2026-07-20", "2026-07-22"]);
    const papers = ["Physics", "English", "Maths"].map((s, i) => newAssessment(String(i), "11", ["cls_11A"], s));
    expect(spreadPapers(papers, { start: "2026-07-18", end: "2026-07-20" }, isOff).map((p) => p.date)).toEqual(["2026-07-18", "2026-07-20", "2026-07-20"]);
  });

  it("shows the board on Exams & Results: make the timetable of a planned exam, set dates for an undated one", async () => {
    seed({ ...base, exm_cycles: [{ id: "c1", title: "Internal exam 2 · Senior", short: "INT2", hierarchyId: "pat_senior", sittingKey: "internal_exam#2", stage: "published", status: "Completed", grades: ["11"] }] });
    expect(screen.queryByText("Create exam")).not.toBeInTheDocument();
    renderUI(<ExamsPage initialTab="timetables" />);
    const board = await screen.findByRole("region", { name: "Exams of the year" });
    expect(board).toHaveTextContent("Next: Internal exam 1, in 7 days · 1 coming up without a timetable");
    // exam by exam, one row per grade: the coming exam first, the one that is over last
    expect(within(board).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["Internal exam 1 · 2 grades", "Semester exam 1 · 2 grades", "Semester exam 2 · 2 grades", "Internal exam 2 · 2 grades"]);
    expect(within(within(board).getByRole("region", { name: "Internal exam 1" })).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Internal exam 1 of Grade 11", "Internal exam 1 of Grade 12"]);
    const next = within(board).getByLabelText("Internal exam 1 of Grade 11");
    expect(next).toHaveTextContent("Semester 1 · 17 Jul 2026 – 22 Jul 2026 · 4 working days");
    expect(next).toHaveTextContent("No timetable yet");
    expect(within(next).getByRole("link", { name: "Timetable of Internal exam 1 of Grade 11" })).toHaveAttribute("href", "/exams/timetable?hierarchy=pat_senior&sitting=internal_exam%231&grade=11");
    expect(within(next).getByRole("link", { name: "Timetable of Internal exam 1 of Grade 11" })).toHaveTextContent("Make timetable");
    expect(within(within(board).getByLabelText("Semester exam 1 of Grade 12")).getByRole("link", { name: "Set the dates of Semester exam 1 of Grade 12" })).toHaveAttribute("href", "/settings?section=calendar");
    const over = within(board).getByLabelText("Internal exam 2 of Grade 11");
    expect(over).toHaveTextContent("Results published");
    expect(within(over).getByRole("link", { name: "Open Internal exam 2 of Grade 11" })).toHaveAttribute("href", "/exams/c1?grade=11");
  });

  it("creates the exam from the calendar: its dates, classes, subjects, marks and marking scheme", async () => {
    seed(base);
    setUrl("/exams/new?hierarchy=pat_senior&sitting=internal_exam%231");
    const { user } = renderUI(<CycleForm />);
    expect(await screen.findByRole("note", { name: "From the academic calendar" })).toHaveTextContent("Internal exam 1 of Senior (Semester 1), from the academic calendar: 17 Jul 2026 – 22 Jul 2026.");
    expect(field("Examination name")).toHaveValue("Internal exam 1 · Senior");
    expect(field("Exam start date")).toHaveValue("2026-07-17");
    expect(field("Exam end date")).toHaveValue("2026-07-22");
    await user.click(screen.getByRole("button", { name: "3. Subjects & Assessment" }));
    expect(screen.getByText("Qn paper marking scheme: 2 sections · 16 questions · 30 marks")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "6. Review & Publish" }));
    await user.click(screen.getByRole("button", { name: "Publish Exam" }));
    await vi.waitFor(() => expect(rowsOf("exm_cycles")).toHaveLength(1));
    expect(rowsOf("exm_cycles")[0]).toMatchObject({ title: "Internal exam 1 · Senior", hierarchyId: "pat_senior", sittingKey: "internal_exam#1", start: "2026-07-17", end: "2026-07-22", classIds: ["cls_11A"] });
    // grade 12 does not sit it; English is left out; Physics is out of 30 with its marking scheme, on the first working day
    expect(rowsOf("exm_papers")).toHaveLength(1);
    expect(rowsOf("exm_papers")[0]).toMatchObject({ grade: "11", subject: "Physics", theory: 30, practical: 0, internal: 0, passMarks: 12, date: "2026-07-17", pattern: paper, evaluatorIds: { cls_11A: "t1" } });
  });

  it("needs only the timetable: the exam is already set up, so publishing writes it", async () => {
    // grade 11 sits two papers here: Physics and English
    seed({ ...base, set_assessment_plans: [{ id: "plan_11", exams: [{ key: "internal_exam#1", included: true, maxMarks: 30, subjects: { Physics: { included: true, maxMarks: 30, passMarks: 12, paper } } }] }, plans[1]] });
    setUrl("/exams/timetable?hierarchy=pat_senior&sitting=internal_exam%231");
    const { user } = renderUI(<ExamTimetablePage />);
    expect(await screen.findByRole("heading", { name: "Internal exam 1 · Senior" })).toBeInTheDocument();
    expect(screen.getByText("Semester 1 · 17 Jul 2026 – 22 Jul 2026 · 4 working days")).toBeInTheDocument();
    expect(screen.getByLabelText("Exam summary")).toHaveTextContent("1 division11-A");
    expect(screen.getByLabelText("Exam summary")).toHaveTextContent("2 papersEvery paper has a day");
    // laid out one paper a day; only working days are offered (not Sunday 19 or the holiday on Tuesday 21)
    const table = screen.getByLabelText("Grade 11 timetable");
    const day = within(table).getByLabelText(/^Day of Physics/) as HTMLSelectElement;
    expect(day).toHaveValue("2026-07-17");
    expect([...day.options].map((o) => o.value)).toEqual(["", "2026-07-17", "2026-07-18", "2026-07-20", "2026-07-22"]);
    expect(within(table).getByLabelText(/^Day of English/)).toHaveValue("2026-07-18");
    // one timing for every paper
    fireEvent.change(screen.getByLabelText("Papers start at"), { target: { value: "10:00" } });
    fireEvent.change(screen.getByLabelText("Duration in minutes"), { target: { value: "90" } });
    await user.click(screen.getByRole("button", { name: "Apply to every paper" }));
    expect(within(table).getByLabelText(/^Start time of English/)).toHaveValue("10:00");
    // no room is asked anywhere
    expect(screen.queryByLabelText("Room of 11-A")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Day by day" })).toHaveTextContent(/Fri, 17 Jul.*Physics.*10:00 AM – 11:30 AM.*11-A/);
    await user.click(screen.getByRole("button", { name: "Publish timetable" }));
    await vi.waitFor(() => expect(rowsOf("exm_cycles")).toHaveLength(1));
    expect(rowsOf("exm_cycles")[0]).toMatchObject({ title: "Internal exam 1 · Senior", hierarchyId: "pat_senior", sittingKey: "internal_exam#1", status: "Scheduled", start: "2026-07-17", end: "2026-07-22" });
    const saved = rowsOf("exm_papers") as { subject: string }[];
    expect(saved.find((p) => p.subject === "Physics")).toMatchObject({ date: "2026-07-17", start: "10:00", duration: 1.5, theory: 30, pattern: paper, setupPublished: true });
    expect(saved.find((p) => p.subject === "English")).toMatchObject({ date: "2026-07-18", start: "10:00" });
    expect(saved.some((p) => "rooms" in p)).toBe(false);
  });

  it("refuses to publish two papers of a class at the same time, and writes nothing", async () => {
    seed({ ...base, set_assessment_plans: [{ id: "plan_11", exams: [{ key: "internal_exam#1", included: true, maxMarks: 30, subjects: {} }] }, plans[1]] });
    setUrl("/exams/timetable?hierarchy=pat_senior&sitting=internal_exam%231");
    const { user } = renderUI(<ExamTimetablePage />);
    await user.selectOptions(await screen.findByLabelText(/^Day of English/), "2026-07-17");
    await user.click(screen.getByRole("button", { name: "Publish timetable" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toMatch(/timetable conflict/);
    expect(rowsOf("exm_cycles")).toHaveLength(0);
  });

  it("a published timetable: no paper is edited in place, a paper is rescheduled to any date with a reason", async () => {
    seed({ ...base,
      exm_cycles: [{ id: "c9", title: "Internal exam 1 · Senior", short: "INT1", hierarchyId: "pat_senior", sittingKey: "internal_exam#1", status: "Scheduled", grades: ["11"], classIds: ["cls_11A"], start: "2026-07-17", end: "2026-07-22" }],
      exm_papers: [{ id: "p9", cycleId: "c9", grade: "11", subject: "Physics", code: "", date: "2026-07-17", start: "09:00", duration: 2, theory: 30, internal: 0, classIds: ["cls_11A"], setupPublished: true, scheduleRevision: 3 }] });
    setUrl("/exams/timetable?hierarchy=pat_senior&sitting=internal_exam%231");
    const { user } = renderUI(<ExamTimetablePage />);
    const table = await screen.findByLabelText("Grade 11 timetable");
    expect(screen.queryByText(/This timetable is published/)).not.toBeInTheDocument();
    expect(table).toHaveTextContent(/Physics.*Fri, 17 Jul.*9:00 AM.*120.*11:00 AM/);
    expect(screen.queryByLabelText(/^Day of Physics/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish timetable" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Download Excel" })).toBeEnabled();
    await user.click(within(table).getByRole("button", { name: "Reschedule Physics, Grade 11" }));
    const dialog = screen.getByRole("dialog");
    // a date after the exam's last day (22 Jul) is accepted
    fireEvent.change(within(dialog).getByLabelText("New date"), { target: { value: "2026-07-27" } });
    await user.click(within(dialog).getByRole("button", { name: "Reschedule" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter a reason");
    expect(examAction).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText("Reason"), "Heavy rain");
    await user.click(within(dialog).getByRole("button", { name: "Reschedule" }));
    await vi.waitFor(() => expect(examAction).toHaveBeenCalledWith("c9", "schedule", expect.objectContaining({
      changes: [expect.objectContaining({ paperId: "p9", revision: 3, date: "2026-07-27", start: "09:00", duration: 2, scheduleStatus: "Scheduled" })],
      window: { start: "2026-07-17", end: "2026-07-27" }, reason: "Heavy rain", notify: true })));
  });

  it("instructions for the students: saved for one timetable, or for every timetable", async () => {
    seed({ ...base, set_config: [year, { id: "exam_instructions", default: "Bring your ID card", exams: { "pat_senior|semester_exam#1": "Old" } }] });
    setUrl("/exams/timetable?hierarchy=pat_senior&sitting=internal_exam%231");
    const { user } = renderUI(<ExamTimetablePage />);
    const card = await screen.findByRole("region", { name: "Instructions for the students" });
    const box = within(card).getByLabelText("Instructions for the students");
    expect(box).toHaveValue("Bring your ID card");
    expect(card).toHaveTextContent("Same for every timetable");
    await user.type(box, "\n- No phones");
    expect(card).toHaveTextContent("Not saved");
    await user.click(within(card).getByRole("button", { name: "Save for this timetable" }));
    await vi.waitFor(() => expect(getRow("set_config", "exam_instructions")).toMatchObject({ default: "Bring your ID card", exams: { "pat_senior|internal_exam#1": "Bring your ID card\nNo phones", "pat_senior|semester_exam#1": "Old" } }));
    await vi.waitFor(() => expect(card).toHaveTextContent("Only this timetable"));
    await user.click(within(card).getByRole("button", { name: "Save for every timetable" }));
    await vi.waitFor(() => expect(getRow("set_config", "exam_instructions")).toMatchObject({ default: "Bring your ID card\nNo phones", exams: {} }));
  });

  it("with a grade in the address, shows the timetable of that grade only", async () => {
    seed({ ...base, set_assessment_plans: [plans[0], { id: "plan_12", exams: [{ key: "internal_exam#1", included: true, maxMarks: 30, subjects: { Physics: { included: true, maxMarks: 30, passMarks: 12, paper: [] } } }] }] });
    setUrl("/exams/timetable?hierarchy=pat_senior&sitting=internal_exam%231&grade=12");
    renderUI(<ExamTimetablePage />);
    expect(await screen.findByRole("heading", { name: "Internal exam 1 · Grade 12" })).toBeInTheDocument();
    expect(screen.getByLabelText("Grade 12 timetable")).toBeInTheDocument();
    expect(screen.queryByLabelText("Grade 11 timetable")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Exam summary")).toHaveTextContent("1 division12-A");
    expect(screen.queryByText(/Showing the timetable of/)).not.toBeInTheDocument();
  });

  it("Exams tab: the year in numbers, the next exam, what is to come and the full list", async () => {
    seed({ ...base, exm_cycles: [{ id: "c1", title: "Internal exam 2 · Senior", short: "INT2", hierarchyId: "pat_senior", sittingKey: "internal_exam#2", stage: "published", status: "Completed" }] });
    renderUI(<ExamsPage />);
    const numbers = await screen.findByRole("region", { name: "Exams of the year in numbers" });
    expect(screen.queryByText(/ACTIVE EXAM|EXAMINATION OVERVIEW/i)).not.toBeInTheDocument();
    expect(numbers).toHaveTextContent(/EXAMS THIS YEAR\s*\d+/);
    expect(numbers).toHaveTextContent(/RESULTS PUBLISHED\s*1 of/);
    // one grade at a time
    expect(within(screen.getByRole("group", { name: "Grade" })).getByRole("button", { name: "Grade 11" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "All exams of the year" })).toHaveTextContent("All exams of the academic year · Grade 11");
    const next = screen.getByRole("region", { name: "Next exam" });
    expect(next).toHaveTextContent("Next exam · Internal exam 1");
    expect(next).toHaveTextContent("In 7 days");
    expect(next).toHaveTextContent("No timetable yet");
    expect(next).toHaveTextContent("The papers of each day show here once the timetable is made.");
    expect(next).not.toHaveTextContent("Classes and subjects");
    const coming = screen.getByRole("region", { name: "Upcoming exams" });
    expect(within(coming).getByLabelText("Internal exam 1 of Senior")).toHaveTextContent(/17 Jul 2026 – 22 Jul 2026.*No timetable yet/);
    expect(within(coming).getByLabelText("Semester exam 1 of Senior")).toHaveTextContent("Not dated");
    const all = screen.getByRole("region", { name: "All exams of the year" });
    expect(within(all).getAllByRole("row").length).toBeGreaterThan(3);
    expect(within(all).getByRole("row", { name: /Internal exam 2/ })).toHaveTextContent("Published");
  });

  it("Exams tab: once a timetable exists, the next exam shows the papers of its next day", async () => {
    seed({ ...base,
      exm_cycles: [{ id: "c9", title: "Internal exam 1 · Senior", short: "INT1", hierarchyId: "pat_senior", sittingKey: "internal_exam#1", status: "Scheduled", start: "2026-07-17", end: "2026-07-22" }],
      exm_papers: [{ id: "p1", cycleId: "c9", grade: "11", subject: "Physics", date: "2026-07-17", start: "09:00", duration: 2, classIds: ["cls_11A"], status: "Scheduled" },
        { id: "p2", cycleId: "c9", grade: "11", subject: "English", date: "2026-07-18", start: "09:00", duration: 2, classIds: ["cls_11A"], status: "Scheduled" }] });
    renderUI(<ExamsPage />);
    const day = within(await screen.findByRole("region", { name: "Next exam" })).getByRole("group", { name: "Papers of the next exam day" });
    expect(day).toHaveTextContent(/17 Jul 2026.*1 paper/);
    expect(day).toHaveTextContent(/Physics.*Grade 11 \(11-A\).*09:00 – 11:00 AM/);
    expect(day).not.toHaveTextContent("English");
    expect(screen.getByRole("region", { name: "Exams today" })).toHaveTextContent("No paper is sat today.");
  });

  it("Exams tab: the papers sat today show above the grades with invigilators, students and subject teachers", async () => {
    seed({ ...base, classes: [{ ...classes[0], room: "204" }, classes[1]],
      staff: [...base.staff, { id: "t2", name: "Teacher Two", department: "Arts", status: "Active" }, { id: "t3", name: "Teacher Three", department: "Arts", status: "Active" }],
      exm_cycles: [{ id: "c9", title: "Internal exam 1 · Senior", short: "INT1", hierarchyId: "pat_senior", sittingKey: "internal_exam#1", status: "Live" },
        { id: "c8", title: "Draft exam", short: "D", status: "Draft" }],
      exm_duties: [{ id: "d1", paperId: "p1", cycleId: "c9", staffId: "t3", role: "Invigilator" }],
      exm_papers: [{ id: "p1", cycleId: "c9", grade: "11", subject: "Physics", date: "2026-07-10", start: "09:00", duration: 2, classIds: ["cls_11A"], invigilatorId: "t2", status: "Scheduled" },
        { id: "p2", cycleId: "c9", grade: "12", subject: "Physics", date: "2026-07-10", start: "13:00", duration: 2, classIds: ["cls_12A"], status: "Scheduled" },
        { id: "p3", cycleId: "c9", grade: "11", subject: "English", date: "2026-07-11", start: "09:00", duration: 2, classIds: ["cls_11A"], status: "Scheduled" },
        { id: "p4", cycleId: "c8", grade: "11", subject: "Chemistry", date: "2026-07-10", start: "09:00", duration: 2, classIds: ["cls_11A"], status: "Scheduled" }] });
    renderUI(<ExamsPage />);
    const todayCard = await screen.findByRole("region", { name: "Exams today" });
    expect(todayCard).toHaveTextContent("2 papers across all grades.");
    const rows = within(todayCard).getAllByRole("row");
    expect(rows[1]).toHaveTextContent(/Physics.*Grade 11.*11-A.*09:00 – 11:00 AM.*Room 204.*Teacher Two, Teacher Three.*1.*Teacher One/);
    expect(rows[2]).toHaveTextContent(/Physics.*Grade 12.*12-A.*No room.*Not assigned.*0.*Not assigned/);
    expect(todayCard).not.toHaveTextContent(/English|Chemistry/);
    // it sits above the grade buttons
    expect(todayCard.compareDocumentPosition(screen.getByRole("group", { name: "Grade" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
