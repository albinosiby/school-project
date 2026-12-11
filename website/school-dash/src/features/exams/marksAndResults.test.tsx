import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { ExamDetailPage } from "./ExamDetailPage";
import { overallReportPdf, overallReportXlsx, studentReportsPdf, studentReportsXlsx } from "./reportFiles";
import { examResults } from "./resultsSummary";
import { callableCalls, getRow, renderUI, screen, seed, setUrl, within } from "@/test/render";
import type { Candidate, Cycle, Mark, Paper } from "./types";

const cycle = { id: "c1", title: "Internal exam 1 · Senior", academicYear: "2026-27", start: "2026-12-01", end: "2026-12-10", status: "Scheduled", publicationState: "published" } as Cycle;
const pattern = [{ key: "a", name: "Section A", questions: 3, marks: 2, attempt: 3 }, { key: "b", name: "Section B", questions: 2, marks: 5, attempt: 1 }];
const paper = (id: string, subject: string, more: Partial<Paper> = {}) => ({ id, cycleId: "c1", subject, code: "", internalType: "Internal", invigilator: "", marksEntered: false, grade: "10", classIds: ["cls_10A"], date: "2026-12-02", start: "09:00",
  duration: 2, theory: 11, internal: 0, passMarks: 4, venue: "", status: "Scheduled", published: [], setupVersion: 1, setupPublished: true, ...more }) as Paper;
const english = paper("p1", "English", { pattern }), maths = paper("p2", "Maths", { theory: 20, passMarks: 8, date: "2026-12-03" });
const student = (n: number, name: string) => ({ id: `cand_s${n}`, studentId: `s${n}`, name, grn: `ADM${n}`, grade: "10", section: "A", cls: "10-A", classId: "cls_10A", roll: String(n) }) as Candidate;
const candidates = [student(1, "Asha"), student(2, "Binu"), student(3, "Chitra")];
const mark = (paperId: string, n: number, more: Partial<Mark>) => ({ id: `${paperId}__cand_s${n}`, paperId, candId: `cand_s${n}`, studentId: `s${n}`, classId: "cls_10A", theory: null, internal: null, medical: false, verified: false, ...more }) as Mark;
const marks = [mark("p1", 1, { theory: 10 }), mark("p1", 2, { theory: 3 }), mark("p1", 3, { status: "Absent" }), mark("p2", 1, { theory: 18 }), mark("p2", 2, { theory: 12 }), mark("p2", 3, { theory: 20 })];
const data = { exm_cycles: [cycle], exm_papers: [english, maths], exm_candidates: candidates, classes: [{ id: "cls_10A", grade: "10", section: "A" }], school: [{ id: "school", name: "Sample School", academicYear: "2026-27" }] };

describe("Marks entry: every subject, a box per question", () => {
  it("shows each subject of the division with the boxes its paper asks for, and saves a question's marks when its box is left", async () => {
    seed(data); setUrl("/exams/c1?tab=marks", { id: "c1" });
    renderUI(<ExamDetailPage />);
    const english = await screen.findByRole("region", { name: "English marks" });
    expect(english).toHaveTextContent("Out of 11 · pass 4");
    expect(english).toHaveTextContent("Section A: 3 × 2 · Section B: 2 × 5 (best 1)");
    // five questions, each out of its marks; Maths has no marking scheme: one box out of 20
    expect(within(english).getAllByRole("columnheader").map((h) => h.textContent).filter((t) => /^Q\d/.test(t ?? ""))).toEqual(["Q1/2", "Q2/2", "Q3/2", "Q4/5", "Q5/5"]);
    const maths = screen.getByRole("region", { name: "Maths marks" });
    expect(within(maths).getByLabelText("Theory marks of Asha, Maths")).toBeInTheDocument();
    expect(within(maths).queryByLabelText(/^Question/)).not.toBeInTheDocument();
    // a mark above what the question is out of is not saved
    const q1 = within(english).getByLabelText("Question 1 of Asha, English");
    fireEvent.change(q1, { target: { value: "3" } }); fireEvent.blur(q1);
    expect(q1).toHaveAttribute("aria-invalid", "true");
    expect(getRow("exm_marks", "p1__cand_s1")).toBeUndefined();
    fireEvent.change(q1, { target: { value: "2" } }); fireEvent.blur(q1);
    await vi.waitFor(() => expect(getRow("exm_marks", "p1__cand_s1")).toMatchObject({ questions: { a: [2, null, null], b: [null, null] }, theory: 2, studentId: "s1", classId: "cls_10A" }));
    const q4 = within(english).getByLabelText("Question 4 of Asha, English");
    fireEvent.change(q4, { target: { value: "5" } }); fireEvent.blur(q4);
    await vi.waitFor(() => expect(getRow("exm_marks", "p1__cand_s1")).toMatchObject({ questions: { a: [2, null, null], b: [5, null] }, theory: 7 }));
    expect(screen.queryByText(/Verify selected/)).not.toBeInTheDocument();
  });

  it("publishes a subject without a separate verification: the entered marks are marked verified first", async () => {
    seed({ ...data, exm_marks: marks }); setUrl("/exams/c1?tab=marks", { id: "c1" });
    const { user } = renderUI(<ExamDetailPage />);
    await user.click(await screen.findByRole("button", { name: "Publish Maths" }));
    await vi.waitFor(() => expect(callableCalls.at(-1)).toEqual(["manageExamination", expect.objectContaining({ action: "subjectPublish", paperId: "p2", classId: "cls_10A" })]));
    expect(getRow("exm_marks", "p2__cand_s1")).toMatchObject({ verified: true });
    // wait for the publish to finish, so its write cannot land in the next test
    expect(await screen.findByText(/Maths: results of .* published to families/)).toBeInTheDocument();
  });
});

describe("Locking the marks entry", () => {
  it("locks one subject, or every open subject of the division at once", async () => {
    seed({ ...data, exm_marks: marks }); setUrl("/exams/c1?tab=marks", { id: "c1" });
    const { user } = renderUI(<ExamDetailPage />);
    await user.click(await screen.findByRole("button", { name: "Lock Maths" }));
    expect(await screen.findByText("Maths: marks entry locked; teachers are told")).toBeInTheDocument();
    await vi.waitFor(() => expect(getRow("exm_papers", "p2")).toMatchObject({ locked: true }));
    await user.click(await screen.findByRole("button", { name: /^Lock marks entry \(/ }));
    await vi.waitFor(() => expect(callableCalls.some(([, call]) => (call as { action: string; paperId: string }).action === "lock" && (call as { paperId: string }).paperId === "p1")).toBe(true));
  });

  it("shows a locked subject as read-only, with Reopen, and it can still be published", async () => {
    seed({ ...data, exm_papers: [english, { ...maths, locked: true }], exm_marks: marks }); setUrl("/exams/c1?tab=marks", { id: "c1" });
    renderUI(<ExamDetailPage />);
    const card = await screen.findByRole("region", { name: "Maths marks" });
    expect(card).toHaveTextContent("Marks entry is locked: teachers cannot change these marks.");
    expect(within(card).getByLabelText("Theory marks of Asha, Maths")).toBeDisabled();
    expect(within(card).getByRole("button", { name: "Reopen Maths" })).toBeEnabled();
    expect(within(card).getByRole("button", { name: "Publish Maths" })).toBeEnabled();
    expect(within(card).queryByRole("button", { name: "Lock Maths" })).not.toBeInTheDocument();
  });
});

describe("Results", () => {
  const results = examResults([english, maths], candidates, marks);
  it("works out pass and fail, absentees, ranks and the toppers of each subject", () => {
    expect(results.students.map((s) => [s.c.name, s.total, s.max, s.pct, s.result, s.rank])).toEqual([["Asha", 28, 31, 90.3, "Pass", 1], ["Binu", 15, 31, 48.4, "Fail", 3], ["Chitra", 20, 31, 64.5, "Fail", 2]]);
    expect(results.stats).toMatchObject({ students: 3, passed: 1, failed: 2, absent: 0, absentees: 1, incomplete: 0, passPct: 33.3, failPct: 66.7, highest: 90.3 });
    expect(results.subjects.map((s) => [s.paper.subject, s.appeared, s.absent, s.passed, s.failed, s.highest, s.toppers.map((c) => c.name)])).toEqual([["English", 2, 1, 1, 1, 10, ["Asha"]], ["Maths", 3, 0, 3, 0, 20, ["Chitra"]]]);
  });

  it("shows the class figures, the top scorers, the subjects with every student's marks, and the downloads", async () => {
    seed({ ...data, exm_marks: marks }); setUrl("/exams/c1?tab=results&grade=10", { id: "c1" });
    renderUI(<ExamDetailPage />);
    const figures = await screen.findByRole("region", { name: "Class performance" });
    expect(figures).toHaveTextContent(/PASSED\s*1.*Pass 33.3%/);
    expect(figures).toHaveTextContent(/FAILED\s*2.*Fail 66.7%/);
    expect(figures).toHaveTextContent(/ABSENT\s*1/);
    expect(screen.getByRole("region", { name: "Top scorers" })).toHaveTextContent("Rank holder: Asha");
    expect(within(screen.getByRole("region", { name: "Subject-wise results" })).getByRole("row", { name: /Maths/ })).toHaveTextContent(/Maths.*20.*3.*0.*100%.*Chitra/);
    expect(within(screen.getByRole("table", { name: "English marks" })).getByRole("row", { name: /Chitra/ })).toHaveTextContent(/AB.*Absent/);
    expect(within(screen.getByRole("region", { name: "Rank list" })).getByRole("row", { name: /Asha/ })).toHaveTextContent(/1.*Asha.*10.*18.*28 \/ 31.*90.3%.*Pass/);
    for (const name of ["Overall report PDF", "Overall report Excel", "All student reports PDF", "All student reports Excel", "Report of Asha as PDF", "Report of Asha as Excel"])
      expect(screen.getByRole("button", { name })).toBeEnabled();
    expect(screen.getByRole("button", { name: /^Publish results \(\d\)$/ })).toBeEnabled();
    expect(screen.queryByRole("tab", { name: "Reports" })).not.toBeInTheDocument();
  });

  it("makes the overall report and the student reports as PDF and Excel", async () => {
    const [regular, malayalam, bold] = await Promise.all(["NotoSans-Regular.ttf", "NotoSansMalayalam-Regular.ttf", "NotoSans-Bold.ttf"].map(async (name) => new Uint8Array(await readFile(`public/fonts/${name}`))));
    const fonts = { regular: regular!, malayalam: malayalam!, bold };
    const input = { school: { name: "Sample School", city: "Chemperi" }, exam: "Internal exam 1", classLabel: "Grade 10", year: "2026-27", generated: new Date("2026-12-10T04:30:00Z"), results };
    const overall = await overallReportPdf(input, fonts), cards = await studentReportsPdf(input, results.students, fonts);
    expect(new TextDecoder().decode(overall.slice(0, 4))).toBe("%PDF");
    expect((await PDFDocument.load(cards)).getPageCount()).toBe(3);
    const sheet = new TextDecoder().decode(overallReportXlsx(input));
    expect(sheet).toContain('<sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Marks" sheetId="2" r:id="rId2"/>');
    expect(sheet).toContain("Chitra");
    expect(new TextDecoder().decode(studentReportsXlsx(input, [results.students[0]!]))).toContain('<sheet name="1 Asha"');
    if (process.env.TIMETABLE_QA_PATH) { const { writeFile } = await import("node:fs/promises"); await writeFile(`${process.env.TIMETABLE_QA_PATH}-overall.pdf`, overall); await writeFile(`${process.env.TIMETABLE_QA_PATH}-cards.pdf`, cards); }
  });
});
