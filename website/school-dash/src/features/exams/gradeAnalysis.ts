// Grade-wise mark analysis of one exam (Results tab): for each grade, how its students did overall and subject by
// subject. Works on the marks as entered, so it fills in while marks entry is going on.
//   • a student's score in a paper = theory + practical + internal; a paper counts for a student once a score is
//     entered and the student was present (absent, medical and disqualified marks are counted apart);
//   • a student's percentage is over the papers that count for them; they pass when they pass every such paper
//     (the paper's pass marks; 33% of its maximum when none is set);
//   • grade-only papers have no numbers and are left out.
import { compareGrades } from "@/lib/academicStreams";
import type { Candidate, Mark, Paper } from "./types";

export type SubjectAnalysis = { subject: string; max: number; entered: number; absent: number; average: number | null; highest: number | null; lowest: number | null; passed: number; passPct: number | null };
export type GradeAnalysis = {
  grade: string;
  students: number;
  /** students with at least one counted paper */
  assessed: number;
  average: number | null;
  passed: number;
  passPct: number | null;
  topper: { name: string; cls: string; pct: number } | null;
  /** students by percentage band, lowest first */
  bands: { label: string; count: number }[];
  subjects: SubjectAnalysis[];
};

export const BANDS: [string, number][] = [["Below 33%", 0], ["33–49%", 33], ["50–59%", 50], ["60–74%", 60], ["75–89%", 75], ["90%+", 90]];
const round1 = (n: number) => Math.round(n * 10) / 10;
const maxOf = (p: Paper) => (p.theory || 0) + (p.practical || 0) + (p.internal || 0);
const passOf = (p: Paper) => (p.passMarks && p.passMarks > 0 ? p.passMarks : maxOf(p) * 0.33);
const present = (m: Mark) => (m.status ?? "Present") === "Present" && !m.medical;
const scoreOf = (m: Mark) => (m.theory == null && m.practical == null && m.internal == null ? null : (m.theory ?? 0) + (m.practical ?? 0) + (m.internal ?? 0));

export function gradeAnalysis(papers: Paper[], candidates: Candidate[], marks: Mark[]): GradeAnalysis[] {
  const numeric = papers.filter((p) => p.assessmentMode !== "grade" && maxOf(p) > 0);
  const byPaper = new Map<string, Mark[]>();
  for (const m of marks) byPaper.set(m.paperId, [...(byPaper.get(m.paperId) ?? []), m]);
  const grades = [...new Set(numeric.map((p) => p.grade))].sort(compareGrades);
  return grades.map((grade) => {
    const own = numeric.filter((p) => p.grade === grade);
    const roster = candidates.filter((c) => c.grade === grade);
    const names = new Map(roster.map((c) => [c.id, c] as const));
    const totals = new Map<string, { score: number; max: number; failed: boolean }>();
    const subjects = own.map((p): SubjectAnalysis => {
      const max = maxOf(p), scores: number[] = [];
      let absent = 0, passed = 0;
      for (const m of byPaper.get(p.id) ?? []) {
        if (!present(m)) { absent++; continue; }
        const score = scoreOf(m);
        if (score == null) continue;
        scores.push(score);
        const ok = score >= passOf(p);
        if (ok) passed++;
        const t = totals.get(m.candId) ?? { score: 0, max: 0, failed: false };
        totals.set(m.candId, { score: t.score + score, max: t.max + max, failed: t.failed || !ok });
      }
      const n = scores.length;
      return { subject: p.subject, max, entered: n, absent, average: n ? round1((scores.reduce((a, b) => a + b, 0) / n / max) * 100) : null,
        highest: n ? Math.max(...scores) : null, lowest: n ? Math.min(...scores) : null, passed, passPct: n ? round1((passed / n) * 100) : null };
    }).sort((a, b) => a.subject.localeCompare(b.subject));
    const people = [...totals].map(([candId, t]) => ({ candId, pct: (t.score / t.max) * 100, failed: t.failed }));
    const assessed = people.length, passed = people.filter((p) => !p.failed).length;
    const best = [...people].sort((a, b) => b.pct - a.pct)[0];
    return {
      grade, students: roster.length, assessed,
      average: assessed ? round1(people.reduce((a, p) => a + p.pct, 0) / assessed) : null,
      passed, passPct: assessed ? round1((passed / assessed) * 100) : null,
      topper: best ? { name: names.get(best.candId)?.name ?? "Student", cls: names.get(best.candId)?.cls ?? "", pct: round1(best.pct) } : null,
      bands: BANDS.map(([label, from], i) => ({ label, count: people.filter((p) => p.pct >= from && p.pct < (BANDS[i + 1]?.[1] ?? 101)).length })),
      subjects,
    };
  });
}
