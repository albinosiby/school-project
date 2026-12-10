"use client";
// Results tab → "Mark analysis by grade": one card per grade of the exam with its average, pass rate, topper, the
// spread of its students over percentage bands, and a subject table (average, highest, lowest, pass rate, absentees).
// Numbers come from the marks as entered (gradeAnalysis.ts), so the card fills in during marks entry.
import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { gradeAnalysis } from "./gradeAnalysis";
import type { Candidate, Mark, Paper } from "./types";

const pct = (n: number | null) => (n == null ? "—" : `${n}%`);
const tone = (n: number | null) => (n == null ? "neutral" : n >= 75 ? "success" : n >= 50 ? "info" : n >= 33 ? "warning" : "danger") as "neutral" | "success" | "info" | "warning" | "danger";

export function GradeAnalysisPanel({ papers, candidates, marks }: { papers: Paper[]; candidates: Candidate[]; marks: Mark[] }) {
  const rows = gradeAnalysis(papers, candidates, marks);
  const [picked, setPicked] = useState("");
  if (!rows.length) return null;
  const g = rows.find((r) => r.grade === picked) ?? rows[0]!;
  const most = Math.max(1, ...g.bands.map((b) => b.count));
  return <Card>
    <CardHeader title={<span className="flex items-center gap-2"><BarChart3 size={16} className="text-secondary" />Mark analysis by grade</span>}
      subtitle="From the marks entered so far. A student passes when they pass every paper they wrote." />
    <div className="space-y-4 px-5 pb-5">
      <div role="tablist" aria-label="Grades" className="flex flex-wrap gap-2">{rows.map((r) => <button key={r.grade} role="tab" type="button" aria-selected={r.grade === g.grade} onClick={() => setPicked(r.grade)}
        className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors", r.grade === g.grade ? "border-secondary bg-secondary text-on-secondary" : "border-outline-variant text-on-surface-variant hover:bg-surface-container-low")}>
        Grade {r.grade}<span className="ml-2 font-normal opacity-80">{pct(r.average)}</span></button>)}</div>

      <section aria-label={`Grade ${g.grade} analysis`} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[["Students assessed", `${g.assessed} of ${g.students}`, g.assessed < g.students ? `${g.students - g.assessed} without marks yet` : "Everyone has marks"],
            ["Average", pct(g.average), "Of each student's total"],
            ["Passed", pct(g.passPct), `${g.passed} of ${g.assessed} students`],
            ["Top score", g.topper ? `${g.topper.pct}%` : "—", g.topper ? `${g.topper.name}${g.topper.cls ? ` · ${g.topper.cls}` : ""}` : "No marks yet"]].map(([label, value, sub]) =>
            <div key={label} className="rounded-xl border border-outline-variant/60 p-3"><p className="text-xs text-on-surface-variant">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p><p className="truncate text-sm text-on-surface-variant" title={sub}>{sub}</p></div>)}
        </div>

        <div aria-label={`Grade ${g.grade} score bands`} role="group" className="rounded-xl border border-outline-variant/60 p-3">
          <p className="text-sm font-semibold">Students by percentage</p>
          <ul className="mt-2 space-y-1.5">{g.bands.map((b) => <li key={b.label} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-sm">
            <span className="text-on-surface-variant">{b.label}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-surface-container"><span className="block h-full rounded-full bg-secondary" style={{ width: `${(b.count / most) * 100}%` }} /></span>
            <span className="text-right font-semibold tabular-nums">{b.count}</span>
          </li>)}</ul>
        </div>

        <div className="overflow-x-auto rounded-xl border border-outline-variant/60"><table aria-label={`Grade ${g.grade} subjects`} className="w-full text-left text-sm">
          <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr>{["Subject", "Out of", "Marks in", "Average", "Highest", "Lowest", "Passed", "Absent"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{g.subjects.map((s) => <tr key={s.subject} className="border-t border-outline-variant/50">
            <th scope="row" className="px-3 py-2 font-medium">{s.subject}</th>
            <td className="px-3 py-2 tabular-nums">{s.max}</td>
            <td className="px-3 py-2 tabular-nums">{s.entered}</td>
            <td className="px-3 py-2"><Badge tone={tone(s.average)}>{pct(s.average)}</Badge></td>
            <td className="px-3 py-2 tabular-nums">{s.highest ?? "—"}</td>
            <td className="px-3 py-2 tabular-nums">{s.lowest ?? "—"}</td>
            <td className="px-3 py-2 tabular-nums">{s.passPct == null ? "—" : `${s.passPct}% (${s.passed})`}</td>
            <td className="px-3 py-2 tabular-nums">{s.absent}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>
  </Card>;
}
