"use client";
// An exam's Marks Entry tab: a division's subjects, one under the other, each with its students and the boxes its
// paper asks for: one box per question when the paper has a qn paper marking scheme (grouped by section, with what
// each question is out of), else one box for the theory marks; plus internal and practical marks when the paper has
// them, or a grade for a grade-only paper. A mark is saved when its box is left. There is no separate verification:
// "Publish" shows the subject's results to families once every student has a mark (or is absent or exempt).
import { useState } from "react";
import { Lock, LockOpen, Send } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Modal, Select, Textarea, useToast, type Tone } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { PaperSection } from "./assessmentPlan";
import { examAction } from "./examService";
import { labelToClassId, paperCoversClass, studentIdOf } from "./logic";
import { markOfStudent, publishSubject, saveMark, type Teaching } from "./markSave";
import { cleanScores, hasScores, patternScore, sectionAnswers } from "./questionMarks";
import { SheetActions } from "./SheetBoard";
import { isSheetOpen, sheetLockedMessage, sheetStatusLabel, sheetTone, type Sheet } from "./sheets";
import { evaluate, type Candidate, type Eval, type Mark, type Paper } from "./types";

const ATTENDANCE = ["Present", "Absent", "Medical Slip", "Exempt", "Disqualified"];
export const resultOf = (e: Eval): { text: string; tone: Tone } =>
  e.state === "invalid" ? { text: "Out of range", tone: "danger" } : e.state === "absent" ? { text: e.grade === "DQ" ? "Disqualified" : "Absent", tone: "warning" }
    : e.state === "medical" ? { text: "Medical", tone: "warning" } : e.state === "exempt" ? { text: "Exempt", tone: "neutral" } : e.state === "pending" ? { text: "Not entered", tone: "neutral" }
      : e.passed === false || e.state === "failed" ? { text: "Fail", tone: "danger" } : { text: "Pass", tone: "success" };
const byRoll = (a: Candidate, b: Candidate) => String(a.roll).localeCompare(String(b.roll), "en", { numeric: true }) || a.name.localeCompare(b.name);

/** One box: a blank or a whole number 0..max is saved when the box is left (or on Enter); anything else turns red and is not saved. */
function Box({ value, max, disabled, label, onCommit, wide }: { value: number | null; max: number; disabled?: boolean; label: string; onCommit: (v: number | null) => void; wide?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? (value === null ? "" : String(value));
  const parsed = shown.trim() === "" ? null : Number(shown);
  const bad = parsed !== null && (!Number.isInteger(parsed) || parsed < 0 || parsed > max);
  const commit = () => {
    if (typed === null || bad) return;
    setTyped(null);
    if (parsed !== value) onCommit(parsed);
  };
  return <input aria-label={label} inputMode="numeric" disabled={disabled} value={shown} placeholder="–" aria-invalid={bad || undefined} title={bad ? `A whole number from 0 to ${max}` : undefined}
    onChange={(e) => setTyped(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    className={cn("h-8 rounded border px-1 text-center font-mono text-sm focus:outline-2 focus:outline-secondary/30 disabled:bg-surface-container disabled:text-on-surface-variant", wide ? "w-14" : "w-10",
      bad ? "border-error bg-error-container/40 text-error" : "border-outline-variant bg-surface-container-lowest")} />;
}

export function MarksEntryBoard({ papers, candidates, marks, sheets, teaching }: { papers: Paper[]; candidates: Candidate[]; marks: Mark[]; sheets: Sheet[]; teaching: Teaching[] }) {
  const toast = useToast();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState("");
  const [reopen, setReopen] = useState<Paper | null>(null);
  const [reason, setReason] = useState("");
  const live = papers.filter((p) => p.scheduleStatus !== "Cancelled");
  const classes = [...new Set(candidates.filter((c) => live.some((p) => paperCoversClass(p, c.cls, c.classId))).map((c) => c.cls))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const cls = classes.includes(picked) ? picked : classes[0] ?? "";
  const inClass = candidates.filter((c) => c.cls === cls).sort(byRoll);
  const classId = inClass[0]?.classId || labelToClassId(cls);
  const subjects = live.filter((p) => paperCoversClass(p, cls, classId)).sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.subject.localeCompare(b.subject));
  if (!classes.length) return <Card><EmptyState title="No students sit this exam" hint="The classes of this exam have no students yet." /></Card>;

  const save = async (paper: Paper, c: Candidate, patch: Partial<Mark>) => {
    try { await saveMark({ paper, candidate: c, cls, current: markOfStudent(marks, paper, c), sheet: sheets.find((s) => s.paperId === paper.id && s.classId === classId), teaching }, patch); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Could not save the marks", "error"); }
  };
  const publish = async (paper: Paper, roster: Candidate[]) => {
    setBusy(paper.id);
    try { await publishSubject({ paper, cls, roster, marks, teaching }); toast(`${paper.subject}: results of ${cls} published to families`); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Could not publish the results", "error"); } finally { setBusy(""); }
  };
  /** Lock: nobody (teachers in the app, or the office here) can change the marks of these papers until they are reopened. */
  const lock = async (list: Paper[]) => {
    setBusy(list.length === 1 ? list[0]!.id : "all");
    try {
      for (const paper of list) await examAction(paper.cycleId, "lock", { paperId: paper.id, locked: true, reason: "" });
      toast(list.length === 1 ? `${list[0]!.subject}: marks entry locked; teachers are told` : `Marks entry locked for ${list.length} subjects; teachers are told`);
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Could not lock the marks entry", "error"); } finally { setBusy(""); }
  };
  const lockable = subjects.filter((p) => !p.locked && !(p.published ?? []).includes(cls) && p.setupPublished !== false && p.scheduleStatus !== "Postponed" && !sheets.some((s) => s.paperId === p.id && s.classId === classId));
  const reopenNow = async () => {
    if (!reopen) return;
    setBusy(reopen.id);
    try { await examAction(reopen.cycleId, "lock", { paperId: reopen.id, locked: false, reason: reason.trim() }); toast(`${reopen.subject}: marks can be edited again; its results are withdrawn until published again`); setReopen(null); setReason(""); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Could not reopen the marks", "error"); } finally { setBusy(""); }
  };

  return <div className="space-y-5">
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div><p className="font-semibold">Marks entry</p><p className="text-sm text-on-surface-variant">Every subject of the division, with a box for each part of its paper. A mark is saved when you leave its box.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {lockable.length > 0
          ? <Button size="sm" variant="outline" disabled={!!busy} title="Teachers can no longer change the marks of these subjects" onClick={() => lock(lockable)}><Lock size={14} />{busy === "all" ? "Locking…" : `Lock marks entry (${lockable.length} subject${lockable.length === 1 ? "" : "s"})`}</Button>
          : subjects.length > 0 && <Badge tone="neutral"><Lock size={12} />Marks entry is locked</Badge>}
        <Select aria-label="Division" className="w-56" value={cls} onChange={(e) => setPicked(e.target.value)}>{classes.map((c) => <option key={c} value={c}>{c} ({candidates.filter((x) => x.cls === c).length} students)</option>)}</Select>
      </div>
    </Card>

    {subjects.map((paper) => {
      const roster = inClass.filter((c) => !paper.studentIds || paper.studentIds.includes(studentIdOf(c)));
      const sheet = sheets.find((s) => s.paperId === paper.id && s.classId === classId);
      const published = (paper.published ?? []).includes(cls);
      const locked = sheet ? !isSheetOpen(sheet.status) : !!paper.locked || !!paper.lockedClassIds?.includes(classId) || published;
      const readOnly = locked || paper.setupPublished === false || paper.scheduleStatus === "Postponed";
      const gradeOnly = paper.assessmentMode === "grade";
      const pattern: PaperSection[] | null = !gradeOnly && paper.pattern?.length ? paper.pattern : null;
      const max = paper.theory + paper.internal + (paper.practical ?? 0);
      const evalOf = (c: Candidate) => evaluate(markOfStudent(marks, paper, c), paper.theory, paper.internal, paper);
      const entered = roster.filter((c) => !["pending", "invalid"].includes(evalOf(c).state)).length;
      let question = 0;
      return <Card key={paper.id} role="region" aria-label={`${paper.subject} marks`} className="min-w-0 overflow-hidden">
        <CardHeader title={<span className="flex flex-wrap items-center gap-2">{paper.subject}<span className="text-sm font-normal text-on-surface-variant">· {gradeOnly ? "Grade only" : `Out of ${max}`}{paper.passMarks ? ` · pass ${paper.passMarks}` : ""}</span></span>}
          subtitle={pattern ? pattern.map((s) => `${s.name}: ${s.questions} × ${s.marks}${s.attempt < s.questions ? ` (best ${s.attempt})` : ""}`).join(" · ") : gradeOnly ? `Grades: ${(paper.gradeOptions ?? []).join(", ")}` : [`Theory ${paper.theory}`, paper.internal ? `Internal ${paper.internal}` : "", paper.practical ? `Practical ${paper.practical}` : ""].filter(Boolean).join(" · ")}
          actions={<div className="flex flex-wrap items-center gap-2">
            <Badge tone={entered === roster.length && roster.length ? "success" : "neutral"}>{entered} of {roster.length} entered</Badge>
            {sheet ? <><Badge tone={sheetTone(sheet.status)}>{sheetStatusLabel[sheet.status]}</Badge><SheetActions sheet={sheet} size="sm" /></>
              : published ? <><Badge tone="success">Published</Badge><Button size="sm" variant="outline" disabled={!!busy} onClick={() => setReopen(paper)}><LockOpen size={14} />Edit marks</Button></>
                : <>
                  {locked ? <><Badge tone="neutral"><Lock size={12} />Locked</Badge><Button size="sm" variant="outline" disabled={!!busy} aria-label={`Reopen ${paper.subject}`} onClick={() => setReopen(paper)}><LockOpen size={14} />Reopen</Button></>
                    : paper.setupPublished !== false && paper.scheduleStatus !== "Postponed" && <Button size="sm" variant="outline" disabled={!!busy} aria-label={`Lock ${paper.subject}`} onClick={() => lock([paper])}><Lock size={14} />Lock</Button>}
                  <Button size="sm" disabled={!!busy || !roster.length} aria-label={`Publish ${paper.subject}`} onClick={() => publish(paper, roster)}><Send size={14} />{busy === paper.id ? "Publishing…" : "Publish"}</Button></>}
          </div>} />
        {readOnly && <p className="px-5 pb-3 text-xs font-medium text-on-surface-variant"><Lock size={12} className="mr-1 inline" />{sheet && locked ? sheetLockedMessage(sheet.status) : published ? "Published to families. Choose Edit marks to change a mark; the results are withdrawn until you publish again." : paper.scheduleStatus === "Postponed" ? "This paper is postponed." : "Marks entry is locked: teachers cannot change these marks. Choose Reopen to allow changes, or Publish to show the results to families."}</p>}
        <div className="overflow-x-auto"><table className="w-full border-t border-outline-variant/50 text-left text-sm">
          <thead className="bg-surface-container-low text-xs text-on-surface-variant">
            {pattern && <tr><th className="sticky left-0 z-10 bg-surface-container-low px-3 pt-2" /><th />
              {pattern.map((s) => <th key={s.key} colSpan={s.questions} className="border-l border-outline-variant/50 px-2 pt-2 text-center font-semibold">{s.name} <span className="font-normal">· {s.marks} mark{s.marks === 1 ? "" : "s"} each{s.attempt < s.questions ? ` · best ${s.attempt}` : ""}</span></th>)}
              <th colSpan={99} /></tr>}
            <tr>
              <th className="sticky left-0 z-10 bg-surface-container-low px-3 py-2">Student</th><th className="px-2 py-2">Attendance</th>
              {gradeOnly ? <th className="px-2 py-2">Grade</th>
                : pattern ? pattern.flatMap((s) => Array.from({ length: s.questions }, (_, i) => <th key={`${s.key}${i}`} className={cn("px-1 py-2 text-center font-medium", i === 0 && "border-l border-outline-variant/50")}>Q{++question}<span className="block text-[10px] font-normal">/{s.marks}</span></th>))
                  : <th className="px-2 py-2 text-center">Theory<span className="block text-[10px] font-normal">/{paper.theory}</span></th>}
              {!gradeOnly && paper.internal > 0 && <th className="px-2 py-2 text-center">Internal<span className="block text-[10px] font-normal">/{paper.internal}</span></th>}
              {!gradeOnly && (paper.practical ?? 0) > 0 && <th className="px-2 py-2 text-center">Practical<span className="block text-[10px] font-normal">/{paper.practical}</span></th>}
              {!gradeOnly && <th className="px-3 py-2 text-right">Total<span className="block text-[10px] font-normal">/{max}</span></th>}
              <th className="px-3 py-2">Result</th>
            </tr>
          </thead>
          <tbody>{roster.map((c) => {
            const m = markOfStudent(marks, paper, c), e = evalOf(c), away = !!m?.status && m.status !== "Present";
            const off = readOnly || away;
            const result = resultOf(e);
            return <tr key={c.id} className="border-t border-outline-variant/50">
              <td className="sticky left-0 z-10 bg-surface-container-lowest px-3 py-1.5 whitespace-nowrap"><span className="font-medium">{c.name}</span><span className="block text-xs text-on-surface-variant">Roll {c.roll}</span></td>
              <td className="px-2 py-1.5"><Select aria-label={`Attendance of ${c.name}, ${paper.subject}`} className="!h-8 w-32 text-xs" disabled={readOnly} value={m?.status ?? "Present"}
                onChange={(ev) => save(paper, c, { status: ev.target.value, ...(ev.target.value !== "Present" ? { ...(pattern ? { questions: {} } : {}), theory: null, internal: null, practical: null, gradeValue: "", medical: ev.target.value === "Medical Slip" } : { medical: false }) })}>
                {ATTENDANCE.map((status) => <option key={status}>{status}</option>)}</Select></td>
              {gradeOnly ? <td className="px-2 py-1.5"><Select aria-label={`Grade of ${c.name}, ${paper.subject}`} className="!h-8 w-28 text-xs" disabled={off} value={m?.gradeValue ?? ""} onChange={(ev) => save(paper, c, { gradeValue: ev.target.value })}>
                <option value="">Not entered</option>{(paper.gradeOptions ?? []).map((g) => <option key={g}>{g}</option>)}</Select></td>
                : pattern ? (() => {
                  let n = 0;
                  return pattern.flatMap((s) => sectionAnswers(s, m?.questions).map((score, i) => {
                    n++;
                    return <td key={`${s.key}${i}`} className={cn("px-1 py-1.5 text-center", i === 0 && "border-l border-outline-variant/50")}>
                      <Box label={`Question ${n} of ${c.name}, ${paper.subject}`} value={score} max={s.marks} disabled={off} onCommit={(v) => {
                        const scores = cleanScores(pattern, m?.questions ?? {});
                        scores[s.key] = scores[s.key]!.map((old, j) => (j === i ? v : old));
                        return save(paper, c, { questions: scores, theory: hasScores(pattern, scores) ? patternScore(pattern, scores).total : null });
                      }} /></td>;
                  }));
                })()
                  : <td className="px-2 py-1.5 text-center"><Box wide label={`Theory marks of ${c.name}, ${paper.subject}`} value={m?.theory ?? null} max={paper.theory} disabled={off || paper.theory === 0} onCommit={(v) => save(paper, c, { theory: v })} /></td>}
              {!gradeOnly && paper.internal > 0 && <td className="px-2 py-1.5 text-center"><Box wide label={`Internal marks of ${c.name}, ${paper.subject}`} value={m?.internal ?? null} max={paper.internal} disabled={off} onCommit={(v) => save(paper, c, { internal: v })} /></td>}
              {!gradeOnly && (paper.practical ?? 0) > 0 && <td className="px-2 py-1.5 text-center"><Box wide label={`Practical marks of ${c.name}, ${paper.subject}`} value={m?.practical ?? null} max={paper.practical!} disabled={off} onCommit={(v) => save(paper, c, { practical: v })} /></td>}
              {!gradeOnly && <td className="px-3 py-1.5 text-right whitespace-nowrap">{e.total === null ? <span className="text-on-surface-variant">–</span> : <><b>{e.total}</b><span className="text-on-surface-variant"> / {max}</span></>}
                {pattern && typeof m?.theory === "number" && !hasScores(pattern, m.questions) && <span className="block text-[10px] text-on-surface-variant">total typed earlier</span>}</td>}
              <td className="px-3 py-1.5"><Badge tone={result.tone}>{gradeOnly && e.grade !== "--" && result.text === "Pass" ? e.grade : result.text}</Badge></td>
            </tr>;
          })}</tbody>
        </table></div>
        {!roster.length && <p className="px-5 py-4 text-sm text-on-surface-variant">No student of {cls} sits this paper.</p>}
      </Card>;
    })}
    {!subjects.length && <Card><EmptyState title="No papers for this division" hint="This division sits no paper of this exam." /></Card>}

    <Modal open={!!reopen} onClose={() => setReopen(null)} title={`Edit the marks of ${reopen?.subject ?? ""}`} subtitle="A reason is kept in the activity log. Published results of this subject are withdrawn until you publish again."
      footer={<><Button variant="ghost" onClick={() => setReopen(null)}>Cancel</Button><Button disabled={!!busy || reason.trim().length < 5} onClick={reopenNow}>Reopen marks</Button></>}>
      <Field label="Reason" required><Textarea aria-label="Reason for reopening" value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} /></Field></Modal>
  </div>;
}
