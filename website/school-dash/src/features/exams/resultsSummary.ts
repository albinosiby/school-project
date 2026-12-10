// The results of an exam, worked out from the marks as they stand (entered marks count, published or not):
// each student's marks in every paper they sit, their total, percentage, result and rank; each subject's figures
// (who appeared, who was absent, pass and fail, average, highest, toppers); and the figures of the whole class.
import { participates } from "../../../../functions/examOperations";
import { markOfStudent } from "./markSave";
import { evaluate, type Candidate, type Eval, type Mark, type Paper } from "./types";

export type Outcome = "Pass" | "Fail" | "Absent" | "Exempt" | "Not entered";
export type SubjectMark = { paper: Paper; max: number; eval: Eval; /** marks scored; null when absent, exempt, not entered or a grade-only paper */ total: number | null; outcome: Outcome };
export type StudentResult = {
  c: Candidate; marks: SubjectMark[]; total: number; max: number; pct: number | null;
  /** Pass: passed every paper sat. Fail: failed or was absent for a paper. Absent: absent for every paper. Incomplete: a mark is still to be entered. */
  result: "Pass" | "Fail" | "Absent" | "Incomplete";
  /** among the students whose marks are complete, by percentage; equal percentages share a rank */
  rank: number | null; absentPapers: number;
};
export type SubjectResult = {
  paper: Paper; max: number; rows: { c: Candidate; mark: SubjectMark }[];
  appeared: number; absent: number; passed: number; failed: number; pending: number;
  passPct: number | null; failPct: number | null; average: number | null; highest: number | null; toppers: Candidate[];
};
export type ExamResults = {
  students: StudentResult[]; subjects: SubjectResult[];
  stats: { students: number; complete: number; passed: number; failed: number; absent: number; incomplete: number; absentees: number; passPct: number | null; failPct: number | null; average: number | null; highest: number | null };
};

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part * 1000) / whole) / 10 : null);
const byRoll = (a: Candidate, b: Candidate) => a.cls.localeCompare(b.cls, "en", { numeric: true }) || String(a.roll).localeCompare(String(b.roll), "en", { numeric: true }) || a.name.localeCompare(b.name);
export const outcomeOf = (e: Eval): Outcome =>
  e.state === "absent" ? "Absent" : e.state === "exempt" || e.state === "medical" ? "Exempt" : e.state === "pending" || e.state === "invalid" ? "Not entered" : e.passed === false || e.state === "failed" ? "Fail" : "Pass";

export function examResults(papers: Paper[], candidates: Candidate[], marks: Mark[]): ExamResults {
  const live = papers.filter((p) => p.scheduleStatus !== "Cancelled").sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.subject.localeCompare(b.subject));
  const maxOf = (p: Paper) => (p.assessmentMode === "grade" ? 0 : p.theory + p.internal + (p.practical ?? 0));
  const students: StudentResult[] = candidates.map((c) => {
    const own = live.filter((p) => participates(p, c)).map((paper): SubjectMark => {
      const e = evaluate(markOfStudent(marks, paper, c), paper.theory, paper.internal, paper), outcome = outcomeOf(e);
      return { paper, max: maxOf(paper), eval: e, total: outcome === "Pass" || outcome === "Fail" ? e.total : null, outcome };
    });
    // a paper the student was absent for counts in what the exam is out of; an exempt one does not
    const counted = own.filter((m) => m.max > 0 && m.outcome !== "Exempt" && m.outcome !== "Not entered");
    const total = counted.reduce((sum, m) => sum + (m.total ?? 0), 0), max = counted.reduce((sum, m) => sum + m.max, 0);
    const sat = own.filter((m) => m.outcome !== "Exempt");
    const result: StudentResult["result"] = own.some((m) => m.outcome === "Not entered") ? "Incomplete" : sat.length && sat.every((m) => m.outcome === "Absent") ? "Absent"
      : sat.some((m) => m.outcome === "Absent" || m.outcome === "Fail") ? "Fail" : "Pass";
    return { c, marks: own, total, max, pct: max > 0 ? pct(total, max) : null, result, rank: null, absentPapers: own.filter((m) => m.outcome === "Absent").length };
  }).filter((s) => s.marks.length).sort((a, b) => byRoll(a.c, b.c));
  const ranked = students.filter((s) => (s.result === "Pass" || s.result === "Fail") && s.pct !== null).sort((a, b) => b.pct! - a.pct! || b.total - a.total);
  ranked.forEach((s, i) => { s.rank = i > 0 && ranked[i - 1]!.pct === s.pct && ranked[i - 1]!.total === s.total ? ranked[i - 1]!.rank : i + 1; });

  const subjects: SubjectResult[] = live.map((paper) => {
    const rows = students.flatMap((s) => { const mark = s.marks.find((m) => m.paper.id === paper.id); return mark ? [{ c: s.c, mark }] : []; });
    const scored = rows.filter((r) => r.mark.outcome === "Pass" || r.mark.outcome === "Fail");
    const totals = scored.map((r) => r.mark.total).filter((t): t is number => t !== null);
    const highest = totals.length ? Math.max(...totals) : null;
    const passed = scored.filter((r) => r.mark.outcome === "Pass").length, failed = scored.length - passed;
    return {
      paper, max: maxOf(paper), rows, appeared: scored.length, absent: rows.filter((r) => r.mark.outcome === "Absent").length, passed, failed, pending: rows.filter((r) => r.mark.outcome === "Not entered").length,
      passPct: pct(passed, scored.length), failPct: pct(failed, scored.length), average: totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) * 10) / totals.length) / 10 : null, highest,
      toppers: highest === null ? [] : scored.filter((r) => r.mark.total === highest).map((r) => r.c),
    };
  }).filter((s) => s.rows.length);

  const passed = students.filter((s) => s.result === "Pass").length, failed = students.filter((s) => s.result === "Fail").length, absent = students.filter((s) => s.result === "Absent").length;
  const complete = passed + failed + absent, percents = ranked.map((s) => s.pct!);
  return { students, subjects, stats: {
    students: students.length, complete, passed, failed, absent, incomplete: students.length - complete, absentees: students.filter((s) => s.absentPapers > 0).length,
    passPct: pct(passed, complete), failPct: pct(failed + absent, complete), average: percents.length ? Math.round((percents.reduce((a, b) => a + b, 0) * 10) / percents.length) / 10 : null, highest: percents.length ? Math.max(...percents) : null,
  } };
}
