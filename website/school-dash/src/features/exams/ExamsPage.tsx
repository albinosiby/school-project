"use client";
import { ExamSummary } from "./ExamSummary";
import { QuestionMarksDialog } from "./QuestionMarksDialog";
import { hasScores, patternScore } from "./questionMarks";
import { YearExamsBoard } from "./YearExamsBoard";
import { ExamsOverview } from "./ExamsOverview";
import { examAction } from "./examService";
import { saveMark } from "./markSave";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Download, ListChecks, Lock, LockOpen, Send, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, Modal, PageHeader, Select, Tabs, Textarea, useToast, type Column } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { downloadCsv } from "@/features/fees/csv";
import { ExamDuties } from "./ExamDuties";
import { YearResults } from "./YearResults";
import { SheetActions } from "./SheetBoard";
import { isSheetOpen, sheetLockedMessage, sheetStatusLabel, sheetTone, type Sheet } from "./sheets";
import { labelToClassId, markError, markValue, paperCoversClass, publishBlocker, rosterOf, studentIdOf, type StudentRow } from "./logic";
import { evaluate, type Candidate, type Cycle, type Eval, type Mark, type Paper } from "./types";

/** draft cycles may hold papers without a date/time yet */
const pubOf = (p?: Paper) => p?.published ?? [];

const stateBadge = (e: Eval) => {
  switch (e.state) {
    case "verified": return <Badge tone="success"><CheckCircle2 size={12} />Verified</Badge>;
    case "passed": return <Badge tone="neutral">✓ Passed</Badge>;
    case "failed": return <Badge tone="warning">Below pass mark</Badge>;
    case "medical": return <Badge tone="warning">Medical / Re-exam</Badge>;
    case "absent": return <Badge tone="warning">{e.grade === "DQ" ? "Disqualified" : "Absent"}</Badge>;
    case "exempt": return <Badge tone="neutral">Exempt</Badge>;
    case "invalid": return <Badge tone="danger"><AlertTriangle size={12} />Error: out of range</Badge>;
    default: return <Badge tone="neutral">Pending</Badge>;
  }
};

/** One mark cell: a blank or a whole number 0..max is saved on blur / Enter; anything else shows an error and is not saved. */
function MarkInput({ value, max, disabled, onCommit, label, what }: { value: number | null; max: number; disabled?: boolean; onCommit: (v: number | null) => void; label: string; what: string }) {
  const [v, setV] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const shown = v ?? (value === null ? "" : String(value));
  const bad = !!err || (value !== null && (value > max || value < 0));
  const commit = () => {
    if (v === null) return;
    const e = markError(v, max, what);
    if (e) return setErr(e);
    setErr(""); setV(null);
    const next = markValue(v);
    if (next !== value) onCommit(next); // unchanged: nothing to write
  };
  return (
    <div>
      <div className="flex items-center gap-2">
        <input aria-label={label} inputMode="numeric" disabled={disabled} value={shown} placeholder="--" aria-invalid={bad || undefined}
          onChange={(e) => { setV(e.target.value); setErr(""); }}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className={`h-9 w-16 rounded border px-2 text-center font-mono text-sm focus:outline-2 focus:outline-secondary/30 ${bad ? "border-error bg-error-container/40 text-error" : "border-outline-variant bg-surface-container-lowest"} disabled:bg-surface-container`} />
        <span className={`font-mono text-xs ${bad ? "text-error" : "text-outline"}`}>/ {max}</span>
      </div>
      {err && <p role="alert" className="mt-1 max-w-40 text-xs text-error">{err}</p>}
    </div>
  );
}

/** a sheet-board row the detail page asked the grid to show */
export type GridFocus = { cls: string; paperId: string };

const PAGE_TABS = [{ id: "exams", label: "Exams" }, { id: "timetables", label: "Timetables" }, { id: "results", label: "Results" }, { id: "duties", label: "Exam duties & invigilation" }] as const;
export type ExamsTab = (typeof PAGE_TABS)[number]["id"];

export function ExamsPage({ cycleOverride, embedded = false, focus = null, initialTab = "exams", onlyGrade = "" }: { cycleOverride?: string; embedded?: boolean; focus?: GridFocus | null; initialTab?: ExamsTab; /** only the divisions of this grade */ onlyGrade?: string } = {}) {
  const toast = useToast();
  const cycles = useCollection<Cycle>("exm_cycles");
  const papers = useCollection<Paper>("exm_papers");
  const candCol = useCollection<Candidate>("exm_candidates");
  const students = useCollection<StudentRow>("students").rows;
  const assignments = useCollection<{ id: string; classId: string; subject: string; teacherId: string }>("assignments").rows;
  const marks = useCollection<Mark>("exm_marks");
  // persisted candidates + generated ones for students without a row yet (a new school has no exm_candidates)
  const cands = useMemo(() => ({ rows: rosterOf(candCol.rows, students) }), [candCol.rows, students]);

  const [showSummary, setShowSummary] = useState(false);
  const [cycleId, setCycleId] = useState<string>("");
  const [tab, setTab] = useState<ExamsTab>(initialTab);
  const [clsPick, setCls] = useState("8-A");
  const [paperId, setPaperId] = useState("");

  const active = cycles.rows.find((c) => c.id === (cycleOverride || cycleId)) ?? cycles.rows.find((c) => c.status === "Live") ?? cycles.rows[0];
  const curId = cycleOverride || cycleId || active?.id || "";
  const cur = cycles.rows.find((c) => c.id === curId);
  // mark sheets of the shown cycle (contract: a paper × division with a sheet follows the sheet workflow)
  const sheets = useCollection<Sheet>("exm_sheets", !!curId, [["cycleId", "==", curId]]).rows.filter((s) => s.cycleId === curId);

  const activePapers = papers.rows.filter((p) => p.cycleId === active?.id && p.scheduleStatus !== "Cancelled");

  // ---------- marks entry ----------
  const classes = [...new Set(cands.rows.filter((c) => (!onlyGrade || c.grade === onlyGrade) && activePapers.some((p) => paperCoversClass(p, c.cls, c.classId))).map((c) => c.cls))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  // fall back to a class that has candidates (the default "8-A" may not exist in this school)
  const cls = classes.includes(clsPick) ? clsPick : classes[0] ?? clsPick;
  const grade = cls.split("-")[0];
  const classPapers = papers.rows.filter((p) => p.cycleId === curId && p.grade === grade && p.scheduleStatus !== "Cancelled" && paperCoversClass(p, cls, cands.rows.find((candidate) => candidate.cls === cls)?.classId));
  const paper = classPapers.find((p) => p.id === paperId) ?? classPapers[0];
  const roster = paper ? cands.rows.filter((c) => c.cls === cls && (!paper.studentIds || paper.studentIds.includes(studentIdOf(c)))) : [];
  const markOf = (cid: string) => marks.rows.find((m) => m.paperId === paper?.id && m.candId === cid);
  const [sel, setSel] = useState<string[]>([]);
  const [qnFor, setQnFor] = useState<Candidate | null>(null);
  const [busy, setBusy] = useState(false), [reopening, setReopening] = useState(false), [reopenReason, setReopenReason] = useState("");
  const classId = roster[0]?.classId || labelToClassId(cls);
  const sheet = paper ? sheets.find((s) => s.paperId === paper.id && s.classId === classId) : undefined;
  const sheetClosed = !!sheet && !isSheetOpen(sheet.status);
  // the detail page's sheet board picks a row: adopt it once per focus change (state adjusted during render, no effect)
  const [seenFocus, setSeenFocus] = useState<GridFocus | null>(null);
  if (focus !== seenFocus) { setSeenFocus(focus); if (focus) { setCls(focus.cls); setPaperId(focus.paperId); setSel([]); } }

  /** writes one candidate's marks; returns false (and toasts unless quiet) on failure */
  const save = async (c: Candidate, patch: Partial<Mark>, quiet = false) => {
    if (!paper) return false;
    try { await saveMark({ paper, candidate: c, cls, current: markOf(c.id), sheet, teaching: assignments }, patch); return true; }
    catch (error) { if (!quiet) toast(error instanceof Error ? error.message : "Could not save marks", "error"); return false; }
  };
  const evOf = (c: Candidate) => evaluate(markOf(c.id), paper?.theory ?? 80, paper?.internal ?? 20, paper);
  const enteredCount = roster.filter((c) => !["pending", "invalid"].includes(evOf(c).state)).length;
  const errCount = roster.filter((c) => evOf(c).state === "invalid").length;
  const isPublished = pubOf(paper).includes(cls);
  const legacyLocked = !!paper?.locked || !!paper?.lockedClassIds?.includes(classId) || isPublished;
  const isMarkLocked = sheet ? sheetClosed : legacyLocked;
  const readOnly = sheet ? sheetClosed || paper?.setupPublished === false || paper?.scheduleStatus === "Cancelled" : legacyLocked || paper?.setupPublished === false || paper?.scheduleStatus === "Postponed";
  /** the paper's qn paper marking scheme: its theory marks are then entered question by question */
  const pattern = paper?.assessmentMode !== "grade" && paper?.pattern?.length ? paper.pattern : null;
  const maxTotal = (paper?.theory ?? 80) + (paper?.internal ?? 20) + (paper?.practical ?? 0);

  type Row = Candidate;
  const markCols: Column<Row>[] = [
    { key: "name", header: "Candidate & roll no", sortValue: (c) => c.roll, render: (c) => (
      <div><div className="font-semibold">{c.name}</div><div className="text-xs text-outline">{c.roll} · GRN {c.grn}</div></div>) },
    ...(paper?.assessmentMode === "grade" ? [{ key: "assessmentGrade", header: "Assessment grade", render: (c: Row) => <Select aria-label={"Grade for " + c.name} disabled={readOnly} value={markOf(c.id)?.gradeValue ?? ""} onChange={(e) => save(c, { gradeValue: e.target.value })}>
      <option value="">Not entered</option>{paper.gradeOptions?.map((grade) => <option key={grade}>{grade}</option>)}</Select> }] : [
    { key: "theory", header: `Theory (max ${paper?.theory ?? 80})`, render: (c: Row) => pattern ? (() => {
      const m = markOf(c.id);
      const entered = hasScores(pattern, m?.questions);
      const score = patternScore(pattern, m?.questions);
      // a total typed before the marking scheme (or imported) stays until question-wise marks replace it
      return <div><Button size="sm" variant={entered || typeof m?.theory !== "number" ? "outline" : "ghost"} aria-label={`Question-wise marks for ${c.name}`} onClick={() => setQnFor(c)}>
        <ListChecks size={14} />{entered ? `${score.total} / ${score.max}` : typeof m?.theory === "number" ? `${m.theory} / ${paper?.theory}` : readOnly ? "Not entered" : "Enter qn-wise"}</Button>
        {entered && <p className="mt-1 text-xs text-outline">{score.attempted} of {score.questions} questions</p>}</div>;
    })() : <MarkInput label={`Theory marks for ${c.name}`} what="Theory" value={markOf(c.id)?.theory ?? null} max={paper?.theory ?? 80} disabled={!paper || readOnly || paper.theory === 0} onCommit={(v) => save(c, { theory: v })} /> },
    { key: "internal", header: `Internal (max ${paper?.internal ?? 20})`, render: (c: Row) => <MarkInput label={`Internal marks for ${c.name}`} what="Internal" value={markOf(c.id)?.internal ?? null} max={paper?.internal ?? 20} disabled={!paper || readOnly || paper.internal === 0} onCommit={(v) => save(c, { internal: v })} /> },
    ...((paper?.practical ?? 0) > 0 ? [{ key: "practical", header: "Practical (max " + paper!.practical + ")", render: (c: Row) => <MarkInput label={"Practical marks for " + c.name} what="Practical" value={markOf(c.id)?.practical ?? null} max={paper!.practical!} disabled={readOnly} onCommit={(value) => save(c, { practical: value })} /> }] : []),
    ]),
    { key: "attendance", header: "Exam attendance", render: (c) => <Select aria-label={"Exam attendance for " + c.name} disabled={!paper || readOnly} value={markOf(c.id)?.status ?? "Present"} onChange={(e) => save(c, { status: e.target.value, ...(e.target.value !== "Present" ? { ...(pattern ? { questions: {} } : {}), theory: null, internal: null, practical: null, gradeValue: "", medical: e.target.value === "Medical Slip" } : { medical: false }) })}>
      {["Present", "Absent", "Medical Slip", "Exempt", "Disqualified"].map((status) => <option key={status}>{status === "Absent" ? "Absent from exam" : status}</option>)}</Select> },
    { key: "total", header: "Total & %", render: (c) => { const e = evOf(c); if (paper?.assessmentMode === "grade") return <span>Grade-only assessment</span>; return e.state === "invalid" ? <span className="font-semibold text-error">{e.total}/{maxTotal} <span className="font-normal">(Invalid)</span></span> : e.total === null ? <span className="text-outline">-- / {maxTotal} (Pending)</span> : <span><b>{e.total}/{maxTotal}</b> <span className="text-outline">({e.pct!.toFixed(1)}%)</span></span>; } },
    { key: "grade", header: "Grade", render: (c) => { const e = evOf(c); return <Badge tone={e.state === "invalid" ? "danger" : e.grade === "--" ? "neutral" : "brand"} className="font-mono">{e.grade}</Badge>; } },
    { key: "status", header: "Validation status", render: (c) => (
      <div className="flex items-center gap-2">{paper?.assessmentMode === "grade" && evOf(c).state === "passed" ? <Badge tone="neutral">Grade recorded</Badge> : stateBadge(evOf(c))}
        {evOf(c).state === "pending" || evOf(c).state === "medical" ? (
          <button type="button" className="cursor-pointer text-xs text-secondary hover:underline" onClick={(e) => { e.stopPropagation(); save(c, { medical: !markOf(c.id)?.medical }); }}>{markOf(c.id)?.medical ? "Clear flag" : "Flag medical"}</button>) : null}
      </div>) },
  ];

  const verifySelected = async () => {
    const targets = roster.filter((c) => sel.includes(c.id) && ["passed", "failed", "verified"].includes(evOf(c).state));
    if (!targets.length) return toast("Select valid, entered rows to verify", "error");
    const ok = (await Promise.all(targets.map((c) => save(c, { verified: true }, true)))).filter(Boolean).length;
    setSel([]);
    if (ok < targets.length) toast(`Verified ${ok} of ${targets.length}; ${targets.length - ok} could not be saved`, "error");
    else toast(`${ok} mark entr${ok > 1 ? "ies" : "y"} verified`);
  };
  // closing the marks window stops teachers editing this paper (the teacher app shows it as submitted) and notifies them
  const toggleLock = async (reason?: string) => {
    if (!paper) return;
    if (isMarkLocked && !reason) { setReopening(true); return; }
    const isReopening = isMarkLocked;
    setBusy(true);
    try {
      await examAction(paper.cycleId, "lock", { paperId: paper.id, locked: !isMarkLocked, reason: reason || "" });
      setReopening(false); setReopenReason("");
      toast(isReopening ? `Marks entry reopened for ${paper.subject}` : `Marks entry locked for ${paper.subject}; teachers notified`);
    } catch (e) { toast(e instanceof Error ? e.message : "Could not update the marks window", "error"); } finally { setBusy(false); }
  };
  const publish = async () => {
    if (!paper) return;
    if (paper.resultRules?.requireApproval && roster.some((c) => ["passed", "failed"].includes(evOf(c).state))) {
      return toast("Verify all entered marks before approving publication", "error");
    }
    const blocker = publishBlocker(roster.map(evOf));
    if (blocker) return toast(blocker, "error");
    const res = await Promise.all(roster.filter((c) => ["passed", "failed"].includes(evOf(c).state)).map((c) => save(c, { verified: true }, true)));
    if (res.includes(false)) return toast(`${res.filter((x) => !x).length} entries could not be verified; nothing was published`, "error");
    setBusy(true);
    try {
      await examAction(paper.cycleId, "subjectPublish", { paperId: paper.id, classId: roster[0]?.classId || labelToClassId(cls) });
      toast(`Subject results published for Grade ${cls} · ${paper.subject}`);
    } catch (e) { toast(e instanceof Error ? e.message : "Could not publish the results", "error"); } finally { setBusy(false); }
  };

  const downloadTab = () => {
    if (!roster.length) return toast("No candidates in this class", "error");
    downloadCsv(`tabulation-${cls}-${paper?.code ?? ""}.csv`, [["Roll", "Candidate", "Theory", "Internal", "Total", "%", "Grade"], ...roster.map((c) => { const m = markOf(c.id); const e = evOf(c); return [c.roll, c.name, m?.theory ?? "", m?.internal ?? "", e.total ?? "", e.pct?.toFixed(1) ?? "", e.grade]; })]);
  };


  return (
    <>
      {!embedded && <>
      <PageHeader title="Exams & Results" subtitle="The year's exams come from Settings. Make each one's timetable, then enter marks and publish results." />

      <Tabs className="mb-5" items={PAGE_TABS.map((t) => ({ ...t }))} value={tab} onChange={(v) => setTab(v as ExamsTab)} />

      {tab === "timetables" && <div role="tabpanel" aria-label="Timetables"><YearExamsBoard cycles={cycles.rows} /></div>}

      {tab === "exams" && <div role="tabpanel" aria-label="Exams"><ExamsOverview cycles={cycles.rows} papers={papers.rows} candidates={cands.rows} teaching={assignments} /></div>}

      {tab === "duties" && <div role="tabpanel" aria-label="Exam duties & invigilation">
        <ExamDuties cycles={cycles.rows.filter((cycle) => cycle.publicationState !== "draft" && cycle.publicationState !== "scheduled")} papers={papers.rows.filter((paper) => !cycles.rows.some((cycle) => cycle.id === paper.cycleId && ["draft", "scheduled"].includes(cycle.publicationState ?? "")))} defaultCycleId={curId} />
      </div>}
      </>}

      {!embedded && tab === "results" && <div role="tabpanel" aria-label="Results"><YearResults /></div>}

      {embedded && <div>
      {!embedded && <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div><h2 className="text-lg font-semibold">Marks &amp; results</h2><p className="mt-1 text-sm text-on-surface-variant">Pick an exam, then enter and verify marks and publish each subject&apos;s results.</p></div>
        <Select aria-label="Exam" className="w-72" value={curId} onChange={(e) => { setCycleId(e.target.value); setPaperId(""); }}>
          {!cycles.rows.length && <option value="">No exams yet</option>}{cycles.rows.map((c) => <option key={c.id} value={c.id}>{c.title || c.short}</option>)}
        </Select>
      </Card>}
      <Card className="mt-6">
        <CardHeader title="SUBJECT MARKS TABULATION & RESULTS VERIFICATION" subtitle="Enter assessment marks or grades and review each student result"
          actions={<span className="flex items-center gap-3 text-on-surface-variant"><span><b className="text-on-surface">{roster.length}</b> Students Enrolled</span><span className="font-semibold text-success">{enteredCount}/{roster.length} Entered</span></span>} />
        <div className="grid gap-3 px-5 pb-4 md:grid-cols-2">
          <Select aria-label="Class" value={cls} onChange={(e) => { setCls(e.target.value); setPaperId(""); setSel([]); }}>
            {classes.length === 0 && <option value={cls}>No candidates yet</option>}
            {classes.map((c) => <option key={c} value={c}>Grade {c.replace("-", " · Section ")} ({cands.rows.filter((x) => x.cls === c).length} Students)</option>)}
          </Select>
          <Select aria-label="Subject paper" value={paper?.id ?? ""} onChange={(e) => setPaperId(e.target.value)}>
            {classPapers.length === 0 && <option value="">No papers for this grade in this cycle</option>}
            {classPapers.map((p) => <option key={p.id} value={p.id}>{p.subject}{p.code ? ` (${p.code})` : ""} · Theory {p.theory} / {p.internalType} {p.internal}</option>)}
          </Select>
        </div>
        {qnFor && pattern && paper && <QuestionMarksDialog key={qnFor.id} student={qnFor.name} subject={paper.subject} pattern={pattern} saved={markOf(qnFor.id)?.questions} readOnly={readOnly}
          onSave={(questions, theory) => save(qnFor, { questions, theory })} onClose={() => setQnFor(null)} />}
        <DataTable rows={roster} columns={markCols} pageSize={6} selectable={!sheet} selected={sel} onSelectedChange={setSel}
          searchText={(c) => `${c.name} ${c.roll} ${c.grn}`}
          toolbarActions={sheet ? undefined : <Button size="sm" variant="outline" onClick={verifySelected} disabled={!sel.length}><ShieldCheck size={14} />Verify selected ({sel.length})</Button>}
          empty={<EmptyState title="No candidates" hint="No roster found for this class." />} />
        {sheet && sheetClosed && <p className="px-5 pb-3 text-xs font-medium text-on-surface-variant"><Lock size={12} className="mr-1 inline" />{sheetLockedMessage(sheet.status)}</p>}
        {!sheet && isMarkLocked && <p className="px-5 pb-3 text-xs font-medium text-on-surface-variant"><Lock size={12} className="mr-1 inline" />Marks entry is locked for this paper. Reopen it to edit marks.</p>}
        {errCount > 0 && <p className="px-5 pb-3 text-xs font-medium text-error">● {errCount} mark entr{errCount > 1 ? "ies require" : "y requires"} correction</p>}
      </Card>

      {cur && !embedded && <div className="mt-6"><Button variant="outline" onClick={() => setShowSummary(!showSummary)}>{showSummary ? "Hide overall results" : "Show overall results"}</Button></div>}
      {cur && showSummary && <ExamSummary cycle={cur} papers={papers.rows.filter((p) => p.cycleId === curId)} candidates={cands.rows} marks={marks.rows} />}

      <Card className="mt-6 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 place-items-center rounded-lg bg-info-container text-secondary"><ClipboardCheck size={18} /></span>
            <div>
              <div className="flex items-center gap-2 font-semibold">Grade {cls} {paper?.subject ?? ""} Marks Entry
                {sheet ? <Badge tone={sheetTone(sheet.status)}>{sheetStatusLabel[sheet.status]}</Badge> : isPublished ? <Badge tone="success">Published to parents</Badge> : errCount ? <Badge tone="danger">Needs correction</Badge> : roster.length && enteredCount === roster.length ? <Badge tone="success">Ready for Final Sign-off</Badge> : <Badge tone="warning">In progress</Badge>}
              </div>
              {sheet
                ? <p className="mt-1 text-on-surface-variant">Sheet: {sheetStatusLabel[sheet.status]} · owner {sheet.ownerName || "Unassigned"}{sheet.version > 1 ? ` · version ${sheet.version}` : ""}{sheet.status === "Returned" && sheet.returnNote ? ` · note: ${sheet.returnNote}` : ""}</p>
                : <p className="mt-1 text-on-surface-variant">Review completed marks before publishing results to parents.</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={downloadTab}><Download size={16} />Download Tabulation (.csv)</Button>
            {sheet ? <SheetActions sheet={sheet} size="md" /> : <>
              <Button variant="outline" onClick={() => toggleLock()} disabled={!paper || busy}>{isMarkLocked ? <LockOpen size={16} /> : <Lock size={16} />}{isMarkLocked ? "Reopen Marks Entry" : "Lock Marks Entry"}</Button>
              <Button onClick={publish} disabled={!paper || isPublished || busy}><Send size={16} />{isPublished ? "Published" : "Publish Subject Results"}</Button>
            </>}
          </div>
        </div>
      </Card>
      </div>}
      <Modal open={reopening} onClose={() => setReopening(false)} title="Reopen marks entry" subtitle="Administrator authorization and a reason are required. Subject results will be withdrawn until they are published again."
        footer={<><Button variant="ghost" onClick={() => setReopening(false)}>Cancel</Button><Button disabled={busy || reopenReason.trim().length < 5} onClick={() => toggleLock(reopenReason)}>Reopen marks entry</Button></>}><Field label="Reason" required><Textarea value={reopenReason} maxLength={2000} onChange={(e) => setReopenReason(e.target.value)} /></Field></Modal>
    </>
  );
}
