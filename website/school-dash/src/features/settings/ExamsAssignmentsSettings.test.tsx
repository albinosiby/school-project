import { describe, expect, it } from "vitest";
import { fireEvent, within } from "@testing-library/react";
import { ExamsAssignmentsSettings } from "./ExamsAssignmentsSettings";
import { field, getRow, renderUI, screen, seed, writes } from "@/test/render";
import { cleanPlan, examSittings, newPlanExam, withKinds, newPlan, paperTotal, planError, subjectAssignments, subjectAttendance, type AssessmentPlan, type KindRef } from "@/features/exams/assessmentPlan";

const classes = [{ id: "cls_9A", grade: "9", section: "A" }, { id: "cls_10A", grade: "10", section: "A" }];
const INT = { key: "internal_exam", name: "Internal exam", short: "INT", count: 3 };
const TE = { key: "term_exam", name: "Term exam", short: "TE", count: 1 };
const hierarchy = { id: "pat_school", name: "Whole school", periodLabel: "Term", grades: ["9", "10"],
  periods: [{ id: "term_1", name: "Term 1", exams: [INT, TE] }, { id: "term_2", name: "Term 2", exams: [{ ...INT, count: 1 }, TE] }] };
const kinds: KindRef[] = [{ key: "internal_exam", name: "Internal exam", perPeriod: { t1: 3, t2: 1 } }, { key: "term_exam", name: "Term exam", perPeriod: { t1: 1 } }];
const scheme9 = { id: "scheme_9", groupKey: "9:", grade: "9", streamId: "", scaleId: "default", coScholastic: [],
  subjects: [{ subject: "Mathematics" }, { subject: "Art" }].map((s) => ({ ...s, code: "", mode: "marks", theory: 80, practical: 0, internal: 20, passMarks: 33, theoryPass: 0, practicalPass: 0, internalPass: 0, weight: 1, gradeOptions: [], duration: 3, enteredBy: "subjectTeacher" })) };
/** opens the exams of the Whole school hierarchy (Grade 9 first) */
const configure = async (user: { click: (el: Element) => Promise<void> }) =>
  user.click(within(await screen.findByLabelText("Whole school hierarchy")).getByRole("button", { name: "Configure exams" }));
const save = () => screen.getByRole("button", { name: /^Save Grade 9 exams/ });

describe("Exams & Assignments settings", () => {
  it("sets up an exam of the Academic Year step by step: subjects, then each subject's marks and question paper", async () => {
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    expect(await screen.findByLabelText("Whole school hierarchy")).toHaveTextContent("0 of 2 configured");
    await configure(user);
    expect(await screen.findByLabelText("Structure of the year")).toHaveTextContent("Grade 9 follows the Whole school hierarchy:");
    expect(screen.getByLabelText("Structure of the year")).toHaveTextContent("Term 1: Internal exam ×3, Term exam");
    expect(screen.queryByRole("button", { name: "New exam" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Configure Internal exam 1" }));
    // step 1: out-of marks a subject starts with
    expect(field("Starting out-of marks")).toHaveValue(25);
    expect(screen.queryByLabelText("Weight %")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next: Subjects" }));
    // step 2: its subjects
    await user.click(screen.getByLabelText("Art examined in Internal exam 1"));
    expect(screen.getByText("1 of 2 subjects chosen.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next: Marks" }));
    // step 3: marks of each chosen subject
    expect(screen.queryByLabelText("Art out of")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mathematics out of"), { target: { value: "40" } });
    expect(screen.getByLabelText("Mathematics pass marks")).toHaveValue(14);
    await user.click(screen.getByRole("button", { name: "Mathematics qn paper marking scheme" }));
    const paper = screen.getByLabelText("Mathematics · Internal exam 1 qn paper marking scheme", { selector: "div" });
    await user.click(within(paper).getByRole("button", { name: "Add section" }));
    fireEvent.change(within(paper).getByLabelText("Section A questions"), { target: { value: "10" } });
    await user.click(within(paper).getByRole("button", { name: "Add section" }));
    fireEvent.change(within(paper).getByLabelText("Section B questions"), { target: { value: "7" } });
    fireEvent.change(within(paper).getByLabelText("Section B marks each"), { target: { value: "6" } });
    fireEvent.change(within(paper).getByLabelText("Section B answer"), { target: { value: "5" } });
    expect(within(paper).getByText("17 questions · 40 marks")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(within(screen.getByLabelText("Internal exam 1 exam")).getByText(/^1 of 2 subjects · out of 40$/)).toBeInTheDocument();
    // every sitting is its own card, term by term, each set up on its own
    const term1 = screen.getByRole("group", { name: "Term 1 exams" });
    expect(within(term1).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Internal exam 1 exam", "Internal exam 2 exam", "Internal exam 3 exam", "Term exam 1 exam"]);
    expect(within(screen.getByRole("group", { name: "Term 2 exams" })).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Internal exam 4 exam", "Term exam 2 exam"]);
    expect(within(screen.getByLabelText("Internal exam 2 exam")).getByText(/^2 of 2 subjects · out of 25$/)).toBeInTheDocument();

    await user.click(screen.getByLabelText("Grade 9 has graded assignments"));
    await user.click(screen.getByLabelText("Art has assignments"));
    fireEvent.change(screen.getByLabelText("Mathematics assignments"), { target: { value: "4" } });
    expect(screen.queryByText(/How the result is made up/)).not.toBeInTheDocument();
    await user.click(save());
    const plan = getRow("set_assessment_plans", "plan_9") as AssessmentPlan;
    expect(plan.exams.map((e) => [e.key, e.maxMarks])).toEqual([["internal_exam#1", 25], ["internal_exam#2", 25], ["internal_exam#3", 25], ["term_exam#1", 80], ["internal_exam#4", 25], ["term_exam#2", 80]]);
    expect(plan.exams[0]).not.toHaveProperty("weight");
    expect(plan.assignments).not.toHaveProperty("weight");
    expect(plan.exams[1]!.subjects.Art).toMatchObject({ included: true });
    expect(plan.exams[0]).toMatchObject({ key: "internal_exam#1", included: true, subjects: {
      Art: { included: false },
      Mathematics: { included: true, maxMarks: 40, passMarks: 14, paper: [expect.objectContaining({ name: "Section A", questions: 10, marks: 1, attempt: 10 }), expect.objectContaining({ name: "Section B", questions: 7, marks: 6, attempt: 5 })] } } });
    expect(plan.exams[3]).toMatchObject({ key: "term_exam#1", maxMarks: 80 });
    // back on the overview: the saved grade in full, with Configure
    const summary = await screen.findByLabelText("Grade 9 summary");
    expect(summary).toHaveTextContent("Configured");
    expect(summary).toHaveTextContent("6 of 6 exams sat · no attendance minimum · 2 assignments per term");
    expect(within(summary).queryByRole("table")).not.toBeInTheDocument();
    await user.click(within(summary).getByRole("button", { name: "Show Grade 9 details" }));
    expect(summary).toHaveTextContent("Assignments2 per subject each term, 10 marks each · 1 of 2 subjects");
    expect(within(summary).getByLabelText("Grade 9 Internal exam 1")).toHaveTextContent("Term 1Internal exam 11 of 2401 of 1 set—");
    expect(within(summary).getByLabelText("Grade 9 Term exam 2")).toHaveTextContent("Term exam 2All 280Not set");
    // tap an exam: its question breakdown in a dialog
    await user.click(within(summary).getByRole("button", { name: "Question breakdown of Internal exam 1" }));
    const dialog = screen.getByRole("dialog", { name: "Grade 9 · Internal exam 1" });
    const maths = within(dialog).getByLabelText("Mathematics breakdown");
    expect(maths).toHaveTextContent("Out of 40 · pass 14");
    expect(maths).toHaveTextContent("Section A101All10Section B76Any 5 of 730");
    expect(maths).toHaveTextContent("Total1740");
    expect(dialog).toHaveTextContent("Not examined: Art");
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Grade 10 summary")).toHaveTextContent("Not set up");
    expect(screen.getByLabelText("Whole school hierarchy")).toHaveTextContent("1 of 2 configured");
    await user.click(within(summary).getByRole("button", { name: "Configure Grade 9" }));
    expect(await screen.findByRole("button", { name: "Configure Internal exam 1" })).toBeInTheDocument();
    expect(plan.assignments).toMatchObject({ enabled: true, subjects: { Art: { enabled: false }, Mathematics: { count: 4 } } });
    expect(getRow("set_assessment_plans", "plan_10")).toBeUndefined();
  });

  it("points to the Academic Year when the grade's terms have no exams", async () => {
    seed({ classes, set_subject_schemes: [scheme9] });
    renderUI(<ExamsAssignmentsSettings />);
    expect(await screen.findByText(/No academic hierarchies yet/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Grade 9, Grade 10 are in no academic hierarchy yet.");
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
  });

  it("refuses a subject's question paper that does not add up to its out-of marks", async () => {
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await configure(user);
    await user.click(await screen.findByRole("button", { name: "Configure Internal exam 1" }));
    await user.click(screen.getByRole("button", { name: "Next: Subjects" }));
    await user.click(screen.getByRole("button", { name: "Next: Marks" }));
    await user.click(screen.getByRole("button", { name: "Art qn paper marking scheme" }));
    await user.click(screen.getByRole("button", { name: "Add section" }));
    await user.click(save());
    expect(screen.getByRole("alert").textContent).toBe("Internal exam 1, Art: the qn paper marking scheme adds up to 5 marks, but the subject is out of 25");
    expect(writes).toHaveLength(0);
  });

  it("uses one subject's marks and paper for all chosen subjects", async () => {
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await configure(user);
    await user.click(await screen.findByRole("button", { name: "Configure Internal exam 1" }));
    await user.click(screen.getByRole("button", { name: "Next: Subjects" }));
    await user.click(screen.getByRole("button", { name: "Next: Marks" }));
    fireEvent.change(screen.getByLabelText("Mathematics out of"), { target: { value: "5" } });
    await user.click(screen.getByRole("button", { name: "Mathematics qn paper marking scheme" }));
    await user.click(screen.getByRole("button", { name: "Add section" }));
    expect(screen.getAllByRole("button", { name: "Use for all subjects" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Use for all subjects" }));
    await user.click(save());
    const plan = getRow("set_assessment_plans", "plan_9") as AssessmentPlan;
    expect(plan.exams[0]!.subjects.Art).toMatchObject({ included: true, maxMarks: 5, passMarks: 2, paper: [expect.objectContaining({ questions: 5, marks: 1 })] });
  });

  it("sets the minimum attendance to sit exams for the grade, an exam and a subject", async () => {
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await configure(user);
    await user.click(await screen.findByLabelText("Minimum attendance to sit exams"));
    fireEvent.change(field("Attendance needed (%)"), { target: { value: "75" } });
    await user.click(screen.getByLabelText(/Each subject's attendance, for that subject's paper/));
    await user.click(screen.getByRole("button", { name: "Configure Term exam 1" }));
    const examPct = screen.getAllByLabelText(/^Attendance needed \(%\)/)[1]!;
    expect(examPct).toHaveAttribute("placeholder", "75");
    fireEvent.change(examPct, { target: { value: "80" } });
    await user.click(screen.getByRole("button", { name: "Next: Subjects" }));
    await user.click(screen.getByRole("button", { name: "Next: Marks" }));
    expect(screen.getByLabelText("Art attendance needed")).toHaveAttribute("placeholder", "80");
    fireEvent.change(screen.getByLabelText("Mathematics attendance needed"), { target: { value: "85" } });
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText(/80% attendance per subject/)).toBeInTheDocument();
    await user.click(save());
    const plan = getRow("set_assessment_plans", "plan_9") as AssessmentPlan;
    expect(plan.examAttendance).toEqual({ enabled: true, percent: 75, basis: "subject" });
    const termExam = plan.exams.find((e) => e.key === "term_exam#1")!;
    expect(termExam).toMatchObject({ minAttendance: 80, attendanceBasis: null, subjects: { Mathematics: { minAttendance: 85 }, Art: { minAttendance: null } } });
    expect(subjectAttendance(plan, termExam, "Mathematics")).toBe(85);
    expect(subjectAttendance(plan, termExam, "Art")).toBe(80);
  });

  it("copies another grade's settings for the same exams", async () => {
    const plan9 = { ...newPlan("9:"), exams: [{ ...newPlanExam({ key: "term_exam#2", name: "Term exam 2" }), maxMarks: 65 }] };
    seed({ classes, set_academic_patterns: [hierarchy], set_assessment_plans: [plan9] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await configure(user);
    await user.click(screen.getByRole("tab", { name: /Grade 10/ }));
    await user.selectOptions(screen.getByLabelText("Copy from grade"), "9:");
    await user.click(screen.getByRole("button", { name: /^Save Grade 10 exams/ }));
    expect(getRow("set_assessment_plans", "plan_10")).toMatchObject({ grade: "10", exams: expect.arrayContaining([expect.objectContaining({ key: "term_exam#2", maxMarks: 65 })]) });
  });
});

describe("each sitting set up on its own", () => {
  it("gives every Internal exam the settings of one", async () => {
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await configure(user);
    await user.click(await screen.findByRole("button", { name: "Configure Internal exam 2" }));
    fireEvent.change(field("Starting out-of marks"), { target: { value: "15" } });
    await user.click(screen.getByRole("button", { name: "Next: Subjects" }));
    await user.click(screen.getByLabelText("Art examined in Internal exam 2"));
    await user.click(screen.getByRole("button", { name: "Use for every Internal exam" }));
    await user.click(save());
    const plan = getRow("set_assessment_plans", "plan_9") as AssessmentPlan;
    for (const key of ["internal_exam#1", "internal_exam#2", "internal_exam#3", "internal_exam#4"])
      expect(plan.exams.find((e) => e.key === key)).toMatchObject({ maxMarks: 15, subjects: { Art: { included: false }, Mathematics: { included: true } } });
    expect(plan.exams.find((e) => e.key === "term_exam#1")).toMatchObject({ maxMarks: 80 });
  });

  it("numbers the sittings through the year and starts them from an older per-exam plan", () => {
    const terms = [{ id: "t1", name: "Term 1" }, { id: "t2", name: "Term 2" }];
    const sittings = examSittings([{ key: "internal_exam", name: "Internal exam", short: "INT", perPeriod: { t1: 2, t2: 1 } }, { key: "term_exam", name: "Term exam", perPeriod: { t2: 1 } }], terms);
    expect(sittings.map((k) => [k.key, k.name, k.short, k.termId])).toEqual([
      ["internal_exam#1", "Internal exam 1", "INT1", "t1"], ["internal_exam#2", "Internal exam 2", "INT2", "t1"],
      ["internal_exam#3", "Internal exam 3", "INT3", "t2"], ["term_exam#1", "Term exam", undefined, "t2"]]);
    const old = { ...newPlan("9:"), exams: [{ ...newPlanExam({ key: "internal_exam", name: "Internal exam" }), maxMarks: 20 }] };
    const plan = withKinds(old, sittings);
    expect(plan.exams.map((e) => [e.key, e.maxMarks])).toEqual([["internal_exam#1", 20], ["internal_exam#2", 20], ["internal_exam#3", 20], ["term_exam#1", 80]]);
  });
});

describe("starting out-of marks", () => {
  it("moves every saved subject still on the old value to the new one, and keeps a subject's own marks", async () => {
    const row = (maxMarks: number) => ({ included: true, maxMarks, passMarks: Math.ceil(maxMarks * 0.33), minAttendance: null, paper: [] });
    const saved = { ...newPlan("9:"), exams: [{ ...newPlanExam({ key: "term_exam#1", name: "Term exam 1" }), subjects: { Mathematics: row(80), Art: row(40) } }] };
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9], set_assessment_plans: [saved] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await user.click(within(await screen.findByLabelText("Grade 9 summary")).getByRole("button", { name: "Configure Grade 9" }));
    await user.click(await screen.findByRole("button", { name: "Configure Term exam 1" }));
    fireEvent.change(field("Starting out-of marks"), { target: { value: "50" } });
    expect(within(screen.getByLabelText("Term exam 1 exam")).getByText(/out of 50 \/ 40/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next: Subjects" }));
    await user.click(screen.getByRole("button", { name: "Next: Marks" }));
    expect(screen.getByLabelText("Mathematics out of")).toHaveValue(50);
    expect(screen.getByLabelText("Mathematics pass marks")).toHaveValue(17);
    expect(screen.getByLabelText("Art out of")).toHaveValue(40);
  });
});

describe("apply to the other grades of the hierarchy", () => {
  it("gives every other grade this grade's exams after a confirmation, keeping each grade's subjects", async () => {
    const scheme10 = { ...scheme9, id: "scheme_10", groupKey: "10:", grade: "10", subjects: [{ ...scheme9.subjects[0]!, subject: "Physics" }, scheme9.subjects[0]!] };
    seed({ classes, set_academic_patterns: [hierarchy], set_subject_schemes: [scheme9, scheme10], set_assessment_plans: [{ ...newPlan("10:"), exams: [] }] });
    const { user } = renderUI(<ExamsAssignmentsSettings />);
    await configure(user);
    await user.click(await screen.findByLabelText("Grade 9 sits Internal exam 3"));
    await user.click(screen.getByRole("button", { name: "Configure Term exam 1" }));
    fireEvent.change(field("Starting out-of marks"), { target: { value: "60" } });
    await user.click(screen.getByRole("button", { name: "Apply to all other Whole school grades" }));
    const confirm = screen.getByRole("alertdialog", { name: "Apply to other grades" });
    expect(confirm).toHaveTextContent("This gives Grade 10 the same exams");
    expect(writes).toHaveLength(0);
    await user.click(within(confirm).getByRole("button", { name: "Yes, apply to 1 grade" }));
    const plan9 = getRow("set_assessment_plans", "plan_9") as AssessmentPlan;
    const plan10 = getRow("set_assessment_plans", "plan_10") as AssessmentPlan;
    expect(plan9.exams.find((e) => e.key === "internal_exam#3")).toMatchObject({ included: false });
    expect(plan10).toMatchObject({ grade: "10", groupKey: "10:" });
    expect(plan10.exams.find((e) => e.key === "internal_exam#3")).toMatchObject({ included: false });
    expect(plan10.exams.find((e) => e.key === "term_exam#1")).toMatchObject({ maxMarks: 60 });
    expect(Object.keys(plan10.exams[0]!.subjects).sort()).toEqual(["Mathematics", "Physics"]);
    expect(plan10.exams.find((e) => e.key === "term_exam#1")!.subjects.Physics).toMatchObject({ included: true, maxMarks: 60 });
  });
});

describe("assessment plan rules", () => {
  it("checks a plan, and reads subject assignments with defaults", () => {
    const plan = { ...newPlan("9:"), exams: [
      newPlanExam(kinds[0]!),
      { ...newPlanExam(kinds[1]!), subjects: { Art: { included: false, maxMarks: 80, passMarks: 27, paper: [] } } }] };
    plan.assignments = { ...plan.assignments, enabled: true, subjects: { Art: { enabled: false, count: null, maxMarks: null } } };
    expect(subjectAssignments(plan.assignments, "Art").enabled).toBe(false);
    expect(subjectAssignments(plan.assignments, "Maths")).toEqual({ enabled: true, count: 2, maxMarks: 10 });
    expect(planError(plan, ["Maths", "Art"], kinds)).toBe("");
    expect(planError({ ...plan, exams: [plan.exams[0]!, { ...plan.exams[1]!, subjects: { Art: { included: false, maxMarks: 80, passMarks: 27, paper: [] }, Maths: { included: false, maxMarks: 80, passMarks: 27, paper: [] } } }] }, ["Maths", "Art"], kinds))
      .toBe("Term exam: include at least one subject");
    expect(paperTotal([{ key: "s", name: "A", questions: 7, marks: 4, attempt: 5 }])).toBe(20);
  });

  it("starts small exams at 25 marks and the final exam at 80", () => {
    expect(newPlanExam(kinds[0]!)).toEqual({ key: "internal_exam", included: true, maxMarks: 25, subjects: {} });
    expect(newPlanExam(kinds[1]!)).toMatchObject({ maxMarks: 80 });
  });

  it("drops subject overrides equal to the defaults when saving", () => {
    const plan = newPlan("9:");
    plan.assignments = { ...plan.assignments, enabled: true, subjects: { Maths: { enabled: true, count: 2, maxMarks: 10 } } };
    expect(cleanPlan(plan).assignments.subjects).toEqual({});
  });
});
