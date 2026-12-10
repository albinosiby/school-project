"use client";
// An exam's Results tab, for a division or all divisions shown: the figures of the class (pass and fail, absentees,
// average), the top scorers and the rank holder, each subject's figures and topper, every student's marks under each
// subject, and the rank list. The reports download from here: the overall report of the class, or a student's own
// report (or everyone's), as PDF or Excel. "Publish" shows the subjects' results to families.
import { useMemo, useState } from "react";
import { ChevronDown, FileSpreadsheet, FileText, Send, Trophy } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, Select, Stat, useToast, type Tone } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { labelToClassId, paperCoversClass, studentIdOf } from "./logic";
import { publishSubject, type Teaching } from "./markSave";
import { markText, overallReportPdf, overallReportXlsx, reportFilename, studentReportsPdf, studentReportsXlsx, type ReportInput } from "./reportFiles";
import { examResults, type Outcome, type StudentResult } from "./resultsSummary";
import type { Sheet } from "./sheets";
import { downloadBytes } from "./timetableFiles";
import type { Candidate, Cycle, Mark, Paper } from "./types";

type SchoolProfile = { id: string; name?: string; city?: string; logoUrl?: string; academicYear?: string };
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const pctText = (v: number | null) => (v === null ? "–" : `${v}%`);
const outcomeTone: Record<Outcome, Tone> = { Pass: "success", Fail: "danger", Absent: "warning", Exempt: "neutral", "Not entered": "neutral" };
const resultTone: Record<StudentResult["result"], Tone> = { Pass: "success", Fail: "danger", Absent: "warning", Incomplete: "neutral" };

export function ResultsBoard({ cycle, papers, candidates, marks, sheets, teaching, scope }: {
  cycle: Cycle; papers: Paper[]; candidates: Candidate[]; marks: Mark[]; sheets: Sheet[]; teaching: Teaching[];
  /** what the page shows when every division is chosen: "Grade 5", or "All classes" */
  scope: string;
}) {
  const toast = useToast();
  const school = useCollection<SchoolProfile>("school").rows.find((row) => row.id === "school");
  const [picked, setPicked] = useState("all");
  const [busy, setBusy] = useState("");
  const live = papers.filter((p) => p.scheduleStatus !== "Cancelled");
  const classes = [...new Set(candidates.filter((c) => live.some((p) => paperCoversClass(p, c.cls, c.classId))).map((c) => c.cls))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const cls = classes.includes(picked) ? picked : "all";
  const shown = useMemo(() => (cls === "all" ? candidates : candidates.filter((c) => c.cls === cls)), [candidates, cls]);
  const results = useMemo(() => examResults(papers, shown, marks), [papers, shown, marks]);
  const { stats: st } = results;
  const ranked = results.students.filter((s) => s.rank !== null).sort((a, b) => a.rank! - b.rank!);
  const examName = cycle.title.split(" · ")[0] || cycle.title;
  const classLabel = cls === "all" ? scope : cls;
  if (!results.students.length) return <Card><EmptyState title="No students sit this exam" hint="Results show here once the classes of the exam have students." /></Card>;

  const input = (): ReportInput => ({ school: { name: school?.name, city: school?.city, logoUrl: school?.logoUrl }, exam: examName, classLabel, year: cycle.academicYear || school?.academicYear || "", generated: new Date(), results });
  const make = async (key: string, file: () => Promise<Uint8Array> | Uint8Array, name: string, type: string) => {
    setBusy(key);
    try { downloadBytes(name, await file(), type); } catch (cause) { toast(cause instanceof Error ? cause.message : "Could not make the file", "error"); } finally { setBusy(""); }
  };
  const overall = (kind: "pdf" | "xlsx") => make(`overall-${kind}`, () => (kind === "pdf" ? overallReportPdf(input()) : overallReportXlsx(input())), reportFilename([examName, classLabel, "results"], kind), kind === "pdf" ? "application/pdf" : XLSX);
  const cards = (kind: "pdf" | "xlsx", students: StudentResult[], label: string) =>
    make(`cards-${kind}-${label}`, () => (kind === "pdf" ? studentReportsPdf(input(), students) : studentReportsXlsx(input(), students)), reportFilename([examName, label, "report"], kind), kind === "pdf" ? "application/pdf" : XLSX);

  // every subject of every division shown that is not published yet (a subject with a mark sheet is published from its sheet)
  const toPublish = (cls === "all" ? classes : [cls]).flatMap((label) => {
    const inClass = candidates.filter((c) => c.cls === label), classId = inClass[0]?.classId || labelToClassId(label);
    return live.filter((p) => paperCoversClass(p, label, classId) && !(p.published ?? []).includes(label) && !sheets.some((s) => s.paperId === p.id && s.classId === classId))
      .map((paper) => ({ paper, label, roster: inClass.filter((c) => !paper.studentIds || paper.studentIds.includes(studentIdOf(c))) })).filter((x) => x.roster.length);
  });
  const publishAll = async () => {
    setBusy("publish");
    const failed: string[] = [];
    let done = 0;
    for (const { paper, label, roster } of toPublish) {
      try { await publishSubject({ paper, cls: label, roster, marks, teaching }); done++; } catch (cause) { failed.push(`${label} ${cause instanceof Error ? cause.message : paper.subject}`); }
    }
    setBusy("");
    if (failed.length) toast(`${done} published, ${failed.length} not: ${failed.slice(0, 2).join(" · ")}${failed.length > 2 ? " …" : ""}`, "error");
    else toast(`Results published to families: ${done} subject${done === 1 ? "" : "s"}`);
  };
  const publishedCount = results.subjects.filter((s) => (cls === "all" ? classes : [cls]).every((label) => !paperCoversClass(s.paper, label, candidates.find((c) => c.cls === label)?.classId) || (s.paper.published ?? []).includes(label))).length;

  return <div className="space-y-5">
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Division" className="w-52" value={cls} onChange={(e) => setPicked(e.target.value)}>
          <option value="all">{scope} · all divisions</option>{classes.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Badge tone={publishedCount === results.subjects.length ? "success" : "neutral"}>{publishedCount} of {results.subjects.length} subjects published</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => overall("pdf")}><FileText size={14} />{busy === "overall-pdf" ? "Making…" : "Overall report PDF"}</Button>
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => overall("xlsx")}><FileSpreadsheet size={14} />Overall report Excel</Button>
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => cards("pdf", results.students, classLabel)}><FileText size={14} />{busy === `cards-pdf-${classLabel}` ? "Making…" : "All student reports PDF"}</Button>
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => cards("xlsx", results.students, classLabel)}><FileSpreadsheet size={14} />All student reports Excel</Button>
        {toPublish.length > 0 && <Button size="sm" disabled={!!busy} onClick={publishAll}><Send size={14} />{busy === "publish" ? "Publishing…" : `Publish results (${toPublish.length})`}</Button>}
      </div>
    </Card>

    <section aria-label="Class performance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Stat label="STUDENTS" value={st.students} sub={st.incomplete ? `${st.incomplete} with marks to enter` : "All marks entered"} subTone={st.incomplete ? "warning" : "success"} />
      <Stat label="PASSED" value={st.passed} sub={`Pass ${pctText(st.passPct)}`} subTone="success" />
      <Stat label="FAILED" value={st.failed + st.absent} sub={`Fail ${pctText(st.failPct)}`} subTone="warning" />
      <Stat label="ABSENT" value={st.absentees} sub="for one or more papers" />
      <Stat label="CLASS AVERAGE" value={pctText(st.average)} sub={`Highest ${pctText(st.highest)}`} subTone="info" />
    </section>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Card role="region" aria-label="Top scorers">
        <CardHeader title={<span className="flex items-center gap-2"><Trophy size={16} className="text-secondary" />Top scorers</span>} subtitle={ranked[0] ? `Rank holder: ${ranked.filter((s) => s.rank === 1).map((s) => s.c.name).join(", ")}` : "Ranks show once marks are entered."} />
        <ol className="divide-y divide-outline-variant/50 border-t border-outline-variant/50">{ranked.slice(0, 5).map((s) => <li key={s.c.id} className="flex items-center gap-3 px-5 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-info-container text-sm font-bold text-secondary">{s.rank}</span>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.c.name}</span><span className="text-xs text-on-surface-variant">{s.c.cls} · Roll {s.c.roll}</span></span>
          <span className="text-right text-sm"><b>{pctText(s.pct)}</b><span className="block text-xs text-on-surface-variant">{s.total} / {s.max}</span></span>
        </li>)}</ol>
      </Card>

      <Card role="region" aria-label="Subject-wise results" className="min-w-0 overflow-hidden">
        <CardHeader title="Subject-wise results" subtitle="Pass and fail, absentees, average and the topper of each subject." />
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Subject</th><th className="p-3 text-right">Out of</th><th className="p-3 text-right">Appeared</th><th className="p-3 text-right">Absent</th><th className="p-3 text-right">Pass %</th><th className="p-3 text-right">Failed</th><th className="p-3 text-right">Average</th><th className="p-3">Topper</th></tr></thead>
          <tbody>{results.subjects.map((s) => <tr key={s.paper.id} className="border-t border-outline-variant/50">
            <td className="p-3 font-medium">{s.paper.subject}</td><td className="p-3 text-right">{s.max || "Grade"}</td><td className="p-3 text-right">{s.appeared}</td><td className="p-3 text-right">{s.absent}</td>
            <td className="p-3 text-right">{pctText(s.passPct)}</td><td className="p-3 text-right">{s.failed}{s.failPct ? <span className="text-xs text-on-surface-variant"> ({s.failPct}%)</span> : null}</td><td className="p-3 text-right">{s.average ?? "–"}</td>
            <td className="p-3">{s.toppers.length ? <>{s.toppers.map((c) => c.name).join(", ")} <span className="text-xs text-on-surface-variant">· {s.highest}</span></> : "–"}</td>
          </tr>)}</tbody></table></div>
      </Card>
    </div>

    <Card role="region" aria-label="Marks by subject">
      <CardHeader title="Marks by subject" subtitle="Every student's marks under each subject. Open a subject to see them." />
      <div className="divide-y divide-outline-variant/50 border-t border-outline-variant/50">{results.subjects.map((s, index) => <details key={s.paper.id} open={index === 0} className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-surface-container-low">
          <span className="flex items-center gap-2 font-semibold"><ChevronDown size={16} className="transition-transform group-open:rotate-180" />{s.paper.subject}<span className="text-sm font-normal text-on-surface-variant">· {s.max ? `out of ${s.max}` : "grade only"}</span></span>
          <span className="flex flex-wrap items-center gap-2 text-sm"><Badge tone="success">{s.passed} passed</Badge>{s.failed > 0 && <Badge tone="danger">{s.failed} failed</Badge>}{s.absent > 0 && <Badge tone="warning">{s.absent} absent</Badge>}{s.pending > 0 && <Badge>{s.pending} not entered</Badge>}</span>
        </summary>
        <div className="overflow-x-auto px-5 pb-4"><table className="w-full text-left text-sm" aria-label={`${s.paper.subject} marks`}>
          <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="py-2 pr-3">Roll</th><th className="py-2 pr-3">Student</th><th className="py-2 pr-3">Class</th><th className="py-2 pr-3 text-right">Marks</th><th className="py-2 pr-3 text-right">%</th><th className="py-2 pr-3">Grade</th><th className="py-2">Result</th></tr></thead>
          <tbody>{[...s.rows].sort((a, b) => (b.mark.total ?? -1) - (a.mark.total ?? -1)).map(({ c, mark }) => <tr key={c.id} className="border-t border-outline-variant/40">
            <td className="py-1.5 pr-3">{c.roll}</td><td className="py-1.5 pr-3 font-medium">{c.name}</td><td className="py-1.5 pr-3">{c.cls}</td>
            <td className="py-1.5 pr-3 text-right">{markText(mark)}{mark.total !== null && s.max ? <span className="text-on-surface-variant"> / {s.max}</span> : null}</td>
            <td className="py-1.5 pr-3 text-right">{mark.eval.pct === null ? "–" : `${Math.round(mark.eval.pct * 10) / 10}%`}</td><td className="py-1.5 pr-3">{mark.eval.grade === "--" ? "–" : mark.eval.grade}</td>
            <td className="py-1.5"><Badge tone={outcomeTone[mark.outcome]}>{mark.outcome}</Badge></td>
          </tr>)}</tbody></table></div>
      </details>)}</div>
    </Card>

    <Card role="region" aria-label="Rank list" className="min-w-0 overflow-hidden">
      <CardHeader title="Rank list" subtitle="Total, percentage, result and rank of every student. Download a student's own report from the row." />
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Rank</th><th className="p-3">Student</th><th className="p-3">Class</th>{results.subjects.map((s) => <th key={s.paper.id} className="p-3 text-center">{s.paper.subject}</th>)}<th className="p-3 text-right">Total</th><th className="p-3 text-right">%</th><th className="p-3">Result</th><th className="p-3 text-right">Report</th></tr></thead>
        <tbody>{[...results.students].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9)).map((s) => <tr key={s.c.id} className="border-t border-outline-variant/50">
          <td className="p-3 font-semibold">{s.rank ?? "–"}</td>
          <td className="p-3"><span className="font-medium">{s.c.name}</span><span className="block text-xs text-on-surface-variant">Roll {s.c.roll}</span></td><td className="p-3">{s.c.cls}</td>
          {results.subjects.map((sub) => <td key={sub.paper.id} className="p-3 text-center">{markText(s.marks.find((m) => m.paper.id === sub.paper.id)) || "·"}</td>)}
          <td className="p-3 text-right whitespace-nowrap">{s.max ? <><b>{s.total}</b><span className="text-on-surface-variant"> / {s.max}</span></> : "–"}</td><td className="p-3 text-right">{pctText(s.pct)}</td>
          <td className="p-3"><Badge tone={resultTone[s.result]}>{s.result}</Badge></td>
          <td className="p-3 text-right whitespace-nowrap">
            <Button size="sm" variant="ghost" disabled={!!busy} aria-label={`Report of ${s.c.name} as PDF`} onClick={() => cards("pdf", [s], s.c.name)}><FileText size={14} />PDF</Button>
            <Button size="sm" variant="ghost" disabled={!!busy} aria-label={`Report of ${s.c.name} as Excel`} onClick={() => cards("xlsx", [s], s.c.name)}><FileSpreadsheet size={14} />Excel</Button></td>
        </tr>)}</tbody></table></div>
      <p className="px-5 py-3 text-xs text-on-surface-variant">AB absent · EX exempt · DQ disqualified · – not entered. A student who is absent for a paper is counted as failed; one absent for every paper as absent.</p>
    </Card>
  </div>;
}
