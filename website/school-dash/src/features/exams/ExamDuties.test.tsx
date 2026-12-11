import { describe, expect, it, vi } from "vitest";
import { ExamDuties } from "./ExamDuties";
import type { Cycle, Paper } from "./types";
import { callableCalls, getRow, renderUI, screen, seed, within } from "@/test/render";

const cycles = [{ id: "cyc_1", title: "Term 2 Pre-Board" }] as Cycle[];
const p = (x: Partial<Paper>): Paper => ({
  id: "pap_1", cycleId: "cyc_1", grade: "8", subject: "Mathematics", code: "MATH-041", date: "2026-11-18", start: "09:00", duration: 2.5, theory: 80, internal: 20,
  internalType: "Internal", venue: "Exam Hall 1", invigilator: "Mrs. Sunita Verma", invigilatorId: "stf_001", status: "Scheduled", marksEntered: false, published: [], classIds: ["cls_8A"], ...x,
});
const math = p({});
// same date, overlapping time, chief: Dr. Manoj Kaushik
const sci = p({ id: "pap_2", grade: "9", subject: "Science", code: "SCI-086", start: "10:00", venue: "Hall 2", invigilator: "Dr. Manoj Kaushik", invigilatorId: "stf_002", classIds: ["cls_9A"] });
const staff = [
  { id: "stf_001", name: "Mrs. Sunita Verma", department: "Mathematics" },
  { id: "stf_002", name: "Dr. Manoj Kaushik", department: "Science" },
  { id: "stf_003", name: "Ms. Ananya Sen", department: "English" },
];
const students = [
  { id: "stu_1", name: "Kabir Nair", grn: "G1", grade: "8", section: "A", roll: 1 },
  { id: "stu_2", name: "Myra Iyer", grn: "G2", grade: "8", section: "A", roll: 2 },
  { id: "stu_3", name: "Other Class", grn: "G3", grade: "8", section: "B", roll: 1 },
];

function open() {
  seed({ staff, students, exm_papers: [math, sci], exm_duties: [] });
  return renderUI(<ExamDuties cycles={cycles} papers={[math, sci]} defaultCycleId="cyc_1" />);
}
const row = (name: string) => screen.getByRole("row", { name });

describe("Invigilation: assign and set the reporting time", () => {
  it("lists each paper with its invigilator, its students and the reporting time, and nothing about halls or roles", () => {
    open();
    const r = row("Mathematics, Grade 8");
    expect(r).toHaveTextContent("Mrs. Sunita Verma");
    expect(r).toHaveTextContent("2 students");
    expect(r).toHaveTextContent("Report by 8:30 AM");
    expect(within(r).getByLabelText("Report before Mathematics, Grade 8")).toHaveValue("30");
    expect(screen.queryByText(/Hall|Venue|Chief|Reliever|Print duty sheet/)).not.toBeInTheDocument();
  });

  it("offers only teachers who are free at that date and time, with a search", async () => {
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Assign an invigilator to Mathematics, Grade 8" }));
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Ms. Ananya SenEnglish"]);
    await user.type(screen.getByLabelText("Search teachers"), "zzz");
    expect(screen.getByText(/No free teacher matches/)).toBeInTheDocument();
  });

  it("gives each division of a paper its own invigilator, and a grade's page offers its divisions instead of grades", async () => {
    const both = p({ classIds: ["cls_8A", "cls_8B"] });
    seed({ staff, students, exm_papers: [both, sci] });
    const { user } = renderUI(<ExamDuties cycles={cycles} papers={[both, sci]} defaultCycleId="cyc_1" initialGrade="8" />);
    expect(screen.queryByLabelText("Grade")).not.toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Science/ })).not.toBeInTheDocument();
    expect(row("Mathematics, Grade 8 A")).toHaveTextContent("2 students");
    expect(within(screen.getByRole("region", { name: "Grade 8 A" })).getAllByRole("row", { name: /Mathematics/ })).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Grade 8 B" })).getByRole("row", { name: "Mathematics, Grade 8 B" })).toHaveTextContent("1 student");
    expect(screen.queryByLabelText("Division")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Assign an invigilator to Mathematics, Grade 8 B" }));
    await user.type(screen.getByLabelText("Search teachers"), "anan{Enter}");
    await vi.waitFor(() => expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "duty", staffId: "stf_003", classIds: ["cls_8B"], candidates: 1 })]));
    expect(await screen.findByText(/Ms\. Ananya Sen assigned to/)).toBeInTheDocument();
  });

  it("assigns an invigilator with the reporting time chosen", async () => {
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Assign an invigilator to Mathematics, Grade 8" }));
    await user.click(screen.getByRole("option", { name: /Ananya/ }));
    await vi.waitFor(() => expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "duty", paperId: "pap_1", staffId: "stf_003", role: "Invigilator", reportBy: "08:30", candidates: 2 })]));
    expect(await screen.findByText(/Ms\. Ananya Sen assigned to/)).toBeInTheDocument();
  });

  it("makes the first teacher of a paper its chief invigilator", async () => {
    const free = p({ invigilatorId: "", invigilator: "" });
    seed({ staff, students, exm_papers: [free] });
    const { user } = renderUI(<ExamDuties cycles={cycles} papers={[free]} defaultCycleId="cyc_1" />);
    expect(screen.getByText("1 paper without an invigilator")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Report before Mathematics, Grade 8"), "15");
    expect(row("Mathematics, Grade 8")).toHaveTextContent("Report by 8:45 AM");
    await user.click(screen.getByRole("button", { name: "Assign an invigilator to Mathematics, Grade 8" }));
    await user.click(screen.getByRole("option", { name: /Ananya/ }));
    await vi.waitFor(() => expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "duty", staffId: "stf_003", role: "Chief Invigilator", dutyId: "chief_pap_1", reportBy: "08:45" })]));
    expect(await screen.findByText(/Ms\. Ananya Sen assigned to/)).toBeInTheDocument();
  });

  it("saves a new reporting time for everyone on the paper", async () => {
    const { user } = open();
    await user.selectOptions(screen.getByLabelText("Report before Mathematics, Grade 8"), "45");
    await vi.waitFor(() => expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "duty", staffId: "stf_001", role: "Chief Invigilator", reportBy: "08:15" })]));
  });

  it("removes an invigilator", async () => {
    const { user } = open();
    await user.click(screen.getByRole("button", { name: "Remove Mrs. Sunita Verma from Mathematics, Grade 8" }));
    await vi.waitFor(() => expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "schedule", reason: "Invigilator removed" })]));
  });
});

describe("Exam duties of the whole year: the exam first, then the grade", () => {
  it("shows no paper until an exam and a grade are chosen, and one exam covers all its sets of grades", async () => {
    const year = [{ id: "cyc_1", title: "Term exam 2 · Primary classes" }, { id: "cyc_2", title: "Term exam 2 · Secondary classes" }, { id: "cyc_3", title: "Internal exam 3 · Primary classes" }] as Cycle[];
    const nine = p({ id: "pap_9", cycleId: "cyc_2", grade: "9", subject: "Science", classIds: ["cls_9A"], invigilatorId: "", invigilator: "" });
    seed({ staff, students, exm_papers: [math, nine], exm_duties: [] });
    const { user } = renderUI(<ExamDuties cycles={year} papers={[math, nine]} defaultCycleId="cyc_1" />);
    expect(within(screen.getByRole("group", { name: "Exam" })).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Term exam 2", "Internal exam 3"]);
    expect(screen.getByRole("button", { name: "Term exam 2" })).toHaveTextContent(/18 Nov 2026.*2 grades · 2 papers.*1 without an invigilator/);
    expect(screen.getByRole("button", { name: "Internal exam 3" })).toHaveTextContent("Dates not set");
    expect(screen.getByText("Choose an exam")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Term exam 2" }));
    expect(within(screen.getByRole("group", { name: "Grade" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Grade 8", "Grade 9"]);
    expect(screen.getByText("Choose a grade")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Grade 9" }));
    expect(row("Science, Grade 9")).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Mathematics/ })).not.toBeInTheDocument();
  });
});

describe("Swap requests from the teacher app", () => {
  const ask = { id: "chief_pap_1_stf_001", dutyId: "chief_pap_1", teacherId: "stf_001", swap: "requested", swapWith: "Ms. Ananya Sen", swapReason: "Medical appointment" };
  it("shows the request with its reason, and approving moves the duty to the colleague and clears the request", async () => {
    seed({ staff, students, exm_papers: [math, sci], exm_duties: [], ed_duty_state: [ask] });
    const { user } = renderUI(<ExamDuties cycles={cycles} papers={[math, sci]} defaultCycleId="cyc_1" />);
    const item = within(screen.getByRole("region", { name: "Swap requests" })).getByRole("listitem", { name: "Swap request of Mrs. Sunita Verma" });
    expect(item).toHaveTextContent("Reason: Medical appointment");
    expect(row("Mathematics, Grade 8")).toHaveTextContent("Swap asked");
    await user.click(within(item).getByRole("button", { name: "Approve: give to Ms. Ananya Sen" }));
    await vi.waitFor(() => expect(getRow("ed_duty_state", ask.id)).toMatchObject({ swap: "", swapDecision: "approved", swapGivenTo: "Ms. Ananya Sen" }));
    expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "duty", dutyId: "chief_pap_1", staffId: "stf_003", role: "Chief Invigilator" })]);
    expect(screen.queryByRole("region", { name: "Swap requests" })).not.toBeInTheDocument();
  });

  it("does not offer a colleague who is busy then, and declining keeps the duty", async () => {
    seed({ staff, students, exm_papers: [math, sci], exm_duties: [], ed_duty_state: [{ ...ask, swapWith: "Dr. Manoj Kaushik" }] });
    const { user } = renderUI(<ExamDuties cycles={cycles} papers={[math, sci]} defaultCycleId="cyc_1" />);
    expect(screen.getByText(/Dr\. Manoj Kaushik is not free at this date and time/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
    const calls = callableCalls.length;
    await user.click(screen.getByRole("button", { name: "Decline" }));
    await vi.waitFor(() => expect(getRow("ed_duty_state", ask.id)).toMatchObject({ swap: "", swapDecision: "declined" }));
    expect(callableCalls).toHaveLength(calls);
  });
});
