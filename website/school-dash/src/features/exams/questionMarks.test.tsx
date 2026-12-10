import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { ExamsPage } from "./ExamsPage";
import { cleanScores, hasScores, patternScore, scoresError } from "./questionMarks";
import { dialog, getRow, renderUI, screen, seed, within, writes } from "@/test/render";

// Section A: 4 questions of 1 mark, all count. Section B: 3 questions of 5 marks, answer any 2.
const pattern = [{ key: "a", name: "Section A", questions: 4, marks: 1, attempt: 4 }, { key: "b", name: "Section B", questions: 3, marks: 5, attempt: 2 }];

describe("Question-wise marks", () => {
  it("adds up the best answers of each section and counts what was attempted", () => {
    const score = patternScore(pattern, { a: [1, 0, null, 1], b: [3, 5, 4] });
    expect(score).toMatchObject({ total: 11, max: 14, attempted: 6, questions: 7 });
    expect(score.sections.map((s) => [s.name, s.scored, s.max, s.attempted, s.counted])).toEqual([["Section A", 2, 4, 3, 3], ["Section B", 9, 10, 3, 2]]);
    // questions are numbered through the paper; the lowest of three answers in Section B does not count
    expect(score.sections[1]!.rows).toEqual([{ n: 5, score: 3, counts: false }, { n: 6, score: 5, counts: true }, { n: 7, score: 4, counts: true }]);
    expect(patternScore(pattern, undefined)).toMatchObject({ total: 0, attempted: 0 });
    expect(hasScores(pattern, { a: [null], b: [] })).toBe(false);
  });

  it("refuses a score outside the question's marks or a fraction, and stores one array per section", () => {
    expect(scoresError(pattern, { a: [2], b: [] })).toBe("Question 1 (Section A) is out of 1");
    expect(scoresError(pattern, { a: [], b: [null, 2.5] })).toBe("Question 6 (Section B) must be a whole number");
    expect(scoresError(pattern, { a: [1, 1, 1, 1], b: [5, 5, 5] })).toBe("");
    expect(cleanScores(pattern, { a: [1], b: [5, 4, 3, 2], other: [9] })).toEqual({ a: [1, null, null, null], b: [5, 4, 3] });
  });

  it("is entered question by question on a paper with a marking scheme; the theory marks follow", async () => {
    seed({
      exm_cycles: [{ id: "cyc_1", title: "Internal exam 1", short: "INT1", status: "Live", grades: ["10"], theoryMax: 14, internalMax: 0 }],
      exm_papers: [{ id: "pap_1", cycleId: "cyc_1", grade: "10", subject: "Physics", code: "", date: "2026-11-18", start: "09:00", duration: 1, theory: 14, internal: 0, practical: 0, passMarks: 5,
        internalType: "Internal", venue: "", invigilator: "", status: "Scheduled", marksEntered: false, published: [], classIds: ["cls_10B"], pattern }],
      students: [{ id: "stu_101", name: "Aarav Sharma", grn: "G1", grade: "10", section: "B", classId: "cls_10B", roll: 1, status: "Active" }],
      assignments: [{ id: "asg_1", classId: "cls_10B", subject: "Physics", teacherId: "stf_025" }],
    });
    const { user } = renderUI(<ExamsPage initialTab="results" />);
    expect(screen.queryByLabelText("Theory marks for Aarav Sharma")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Question-wise marks for Aarav Sharma" }));
    const box = dialog("Aarav Sharma · Physics");
    expect(within(box).getByLabelText("Section B")).toHaveTextContent("3 questions × 5 marks · answer any 2");
    const q = (n: number, value: string) => fireEvent.change(within(box).getByLabelText(`Question ${n} of Aarav Sharma`), { target: { value } });
    q(1, "1"); q(2, "0"); q(4, "1"); q(5, "3"); q(6, "5"); q(7, "4");
    expect(box).toHaveTextContent("11 / 14 · 6 of 7 questions attempted");
    expect(within(box).getByLabelText("Section B")).toHaveTextContent("not counted");
    // a score above the question's marks blocks the save
    q(3, "2");
    expect(within(box).getByRole("alert")).toHaveTextContent("Question 3 (Section A) is out of 1");
    expect(within(box).getByRole("button", { name: "Save marks" })).toBeDisabled();
    q(3, "");
    await user.click(within(box).getByRole("button", { name: "Save marks" }));
    await screen.findByRole("button", { name: "Question-wise marks for Aarav Sharma" });
    expect(getRow("exm_marks", "pap_1__cand_stu_101")).toMatchObject({ theory: 11, questions: { a: [1, 0, null, 1], b: [3, 5, 4] }, studentId: "stu_101", teacherId: "stf_025", verified: false });
    expect(screen.getByRole("button", { name: "Question-wise marks for Aarav Sharma" })).toHaveTextContent("11 / 14");
    expect(screen.getByText("6 of 7 questions")).toBeInTheDocument();
    expect(writes.length).toBeGreaterThan(0);
  });
});
