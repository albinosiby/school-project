import { describe, expect, it } from "vitest";
import { renderUI, screen, within } from "@/test/render";
import { gradeAnalysis } from "./gradeAnalysis";
import { GradeAnalysisPanel } from "./GradeAnalysisPanel";
import type { Candidate, Mark, Paper } from "./types";

const paper = (id: string, grade: string, subject: string, extra: Partial<Paper> = {}) => ({ id, cycleId: "c1", grade, subject, theory: 80, internal: 20, passMarks: 35, ...extra }) as Paper;
const cand = (id: string, name: string, grade: string) => ({ id, name, grade, cls: `${grade}-A`, section: "A", roll: "", grn: "" }) as Candidate;
const mark = (paperId: string, candId: string, theory: number | null, internal: number | null, extra: Partial<Mark> = {}) => ({ id: `${paperId}__${candId}`, paperId, candId, theory, internal, medical: false, verified: false, ...extra }) as Mark;

const papers = [paper("p1", "10", "Maths"), paper("p2", "10", "English"), paper("p3", "9", "Maths"), paper("p4", "10", "Art", { assessmentMode: "grade" })];
const candidates = [cand("cand_a", "Asha", "10"), cand("cand_b", "Bala", "10"), cand("cand_c", "Chitra", "10"), cand("cand_d", "Dev", "9")];
const marks = [
  mark("p1", "cand_a", 72, 18), mark("p2", "cand_a", 60, 20), // 90 + 80 = 170/200 = 85%
  mark("p1", "cand_b", 20, 10), mark("p2", "cand_b", 50, 10), // 30 (fail) + 60 = 90/200 = 45%
  mark("p1", "cand_c", null, null, { status: "Absent" }), // absent in Maths, no English mark yet
  mark("p3", "cand_d", 40, 10),
];

describe("grade-wise mark analysis", () => {
  it("gives each grade its average, pass rate, topper, bands and subject numbers", () => {
    const [nine, ten] = gradeAnalysis(papers, candidates, marks);
    expect([nine!.grade, ten!.grade]).toEqual(["9", "10"]);
    expect(ten).toMatchObject({ students: 3, assessed: 2, average: 65, passed: 1, passPct: 50, topper: { name: "Asha", cls: "10-A", pct: 85 } });
    expect(ten!.bands.map((b) => b.count)).toEqual([0, 1, 0, 0, 1, 0]);
    // the grade-only paper is left out
    expect(ten!.subjects.map((s) => s.subject)).toEqual(["English", "Maths"]);
    expect(ten!.subjects[1]).toEqual({ subject: "Maths", max: 100, entered: 2, absent: 1, average: 60, highest: 90, lowest: 30, passed: 1, passPct: 50 });
    expect(nine).toMatchObject({ students: 1, assessed: 1, average: 50, passPct: 100 });
    expect(gradeAnalysis(papers, candidates, [])[0]).toMatchObject({ assessed: 0, average: null, passPct: null, topper: null });
  });

  it("shows a grade at a time on the Results tab", async () => {
    const { user } = renderUI(<GradeAnalysisPanel papers={papers} candidates={candidates} marks={marks} />);
    expect(screen.getByRole("tab", { name: /Grade 9/ })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: /Grade 10/ }));
    const panel = screen.getByLabelText("Grade 10 analysis");
    expect(panel).toHaveTextContent("Students assessed2 of 31 without marks yet");
    expect(panel).toHaveTextContent("Average65%");
    expect(panel).toHaveTextContent("Passed50%1 of 2 students");
    expect(panel).toHaveTextContent("Top score85%Asha · 10-A");
    const maths = within(screen.getByRole("table", { name: "Grade 10 subjects" })).getByRole("row", { name: /Maths/ });
    expect(maths).toHaveTextContent("Maths100260%903050% (1)1");
  });

  it("shows nothing for an exam without numeric papers", () => {
    renderUI(<GradeAnalysisPanel papers={[papers[3]!]} candidates={candidates} marks={[]} />);
    expect(screen.queryByText("Mark analysis by grade")).not.toBeInTheDocument();
  });
});
