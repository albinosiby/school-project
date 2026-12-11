"use client";
// Results of the year's exams (Exams & Results, Results tab): choose the exam, then one of its grades, and that
// grade's results show: class figures, toppers, every subject's marks, the rank list and the report downloads.
// One exam of the year is one cycle per set of grades ("Term exam 2 · Primary classes"); the cards join them by name.
import { useMemo, useState } from "react";
import { BarChart3, PencilLine } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { compareGrades } from "@/lib/academicStreams";
import { useCollection } from "@/lib/useCollection";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { fmtDate } from "@/lib/format";
import { rosterOf, type StudentRow } from "./logic";
import { MarksEntryBoard } from "./MarksEntryBoard";
import { ResultsBoard } from "./ResultsBoard";
import type { Teaching } from "./markSave";
import type { Sheet } from "./sheets";
import type { Candidate, Cycle, Mark, Paper } from "./types";

const examName = (c: Cycle) => c.title.split(" · ")[0] ?? c.title;
const gradeName = (g: string) => (/^\d+$/.test(g) ? `Grade ${g}` : g);
const live = (p: Paper) => !["Postponed", "Cancelled"].includes(p.scheduleStatus || "");

export function YearResults() {
  const cycles = useCollection<Cycle>("exm_cycles").rows.filter((c) => !["draft", "scheduled"].includes(c.publicationState ?? ""));
  const papers = useCollection<Paper>("exm_papers").rows;
  const students = useCollection<StudentRow>("students").rows, candidateRows = useCollection<Candidate>("exm_candidates").rows;
  const candidates = useMemo(() => rosterOf(candidateRows, students), [candidateRows, students]);
  const marks = useCollection<Mark>("exm_marks").rows;
  const sheets = useCollection<Sheet>("exm_sheets").rows;
  const teaching = useCollection<Teaching>("assignments").rows;
  const { date: today } = useSchoolClock();
  const [exam, setExam] = useState("");
  const [grade, setGrade] = useState("");
  const [view, setView] = useState<"results" | "marks">("results");

  const cards = [...new Set(cycles.map(examName))].map((name) => {
    const ids = new Set(cycles.filter((c) => examName(c) === name).map((c) => c.id));
    const own = papers.filter((p) => ids.has(p.cycleId) && live(p));
    const days = own.map((p) => p.date).filter(Boolean).sort(), start = days[0] ?? "", end = days[days.length - 1] ?? "";
    return { name, start, end, papers: own.length, grades: new Set(own.map((p) => p.grade)).size, published: own.filter((p) => (p.published ?? []).length > 0).length,
      state: !start ? "" : today < start ? "Upcoming" : today > end ? "Over" : "Ongoing" };
  });
  const examPapers = papers.filter((p) => live(p) && cycles.some((c) => c.id === p.cycleId && examName(c) === exam));
  const grades = [...new Set(examPapers.map((p) => p.grade))].sort(compareGrades);
  const shown = grades.includes(grade) ? grade : "";
  const gradePapers = examPapers.filter((p) => p.grade === shown);
  const cycle = cycles.find((c) => c.id === gradePapers[0]?.cycleId);

  return (
    <>
      <Card role="region" aria-label="Results">
        <CardHeader title="Results" subtitle="Choose an exam and a grade to see its results, enter marks, and download the reports." />
        {!cards.length ? <div className="pb-5"><EmptyState title="No exams yet" hint="Results show here once an exam's timetable is published." /></div> : <div className="space-y-3 px-5 pb-5">
          <div role="group" aria-label="Exam"><p className="t-label-caps mb-1.5 !text-[11px] text-on-surface-variant">1. Choose the exam</p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map((x) => <button key={x.name} type="button" aria-pressed={x.name === exam} aria-label={x.name} onClick={() => { setExam(x.name); setGrade(""); }}
              className={`rounded-lg border p-4 text-left transition ${x.name === exam ? "border-secondary bg-secondary/10 ring-1 ring-secondary" : "border-outline-variant/70 bg-surface-container-lowest hover:border-secondary"}`}>
              <span className="flex items-start justify-between gap-2"><span className="font-semibold">{x.name}</span>{x.state && <Badge tone={x.state === "Ongoing" ? "success" : x.state === "Upcoming" ? "info" : "neutral"}>{x.state}</Badge>}</span>
              <span className="mt-1 block text-sm text-on-surface-variant">{x.start ? `${fmtDate(x.start)}${x.end && x.end !== x.start ? ` – ${fmtDate(x.end)}` : ""}` : "Dates not set"}</span>
              <span className="mt-2 block text-xs text-on-surface-variant">{x.grades} grade{x.grades === 1 ? "" : "s"} · {x.papers} paper{x.papers === 1 ? "" : "s"}</span>
              {x.papers > 0 && <span className={`mt-1 block text-xs font-medium ${x.published === x.papers ? "text-success" : "text-on-surface-variant"}`}>{x.published === x.papers ? "All results published" : `${x.published} of ${x.papers} papers published`}</span>}
            </button>)}</div></div>
          {exam && <div role="group" aria-label="Grade"><p className="t-label-caps mb-1.5 !text-[11px] text-on-surface-variant">2. Choose the grade</p>
            <div className="flex flex-wrap gap-2">{grades.map((g) => <button key={g} type="button" aria-pressed={g === shown} onClick={() => setGrade(g)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${g === shown ? "border-secondary bg-secondary text-on-secondary" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-secondary hover:text-secondary"}`}>{gradeName(g)}</button>)}
              {!grades.length && <span className="text-sm text-on-surface-variant">This exam has no published timetable yet.</span>}</div></div>}
          {(!exam || !shown) && <EmptyState title={exam ? "Choose a grade" : "Choose an exam"} hint={exam ? `The results of ${exam} for that grade show here.` : "Then choose a grade to see its results."} />}
        </div>}
      </Card>
      {cycle && shown && <div className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">{exam} · {gradeName(shown)}</h3>
          <div role="tablist" aria-label="Results or marks entry" className="inline-flex rounded-lg border border-outline-variant bg-surface-container-lowest p-0.5">
            {([["results", "Results", BarChart3], ["marks", "Enter marks", PencilLine]] as const).map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${view === id ? "bg-secondary text-on-secondary" : "text-on-surface-variant hover:text-secondary"}`}><Icon size={14} />{label}</button>)}
          </div>
        </div>
        {view === "marks" ? <MarksEntryBoard key={`${cycle.id}|${shown}`} papers={gradePapers} candidates={candidates.filter((c) => c.grade === shown)} marks={marks}
          sheets={sheets.filter((s) => gradePapers.some((p) => p.id === s.paperId))} teaching={teaching} />
        : <ResultsBoard key={`${cycle.id}|${shown}`} cycle={cycle} papers={gradePapers} candidates={candidates.filter((c) => c.grade === shown)} marks={marks}
          sheets={sheets.filter((s) => gradePapers.some((p) => p.id === s.paperId))} teaching={teaching} scope={gradeName(shown)} />}
      </div>}
    </>
  );
}
