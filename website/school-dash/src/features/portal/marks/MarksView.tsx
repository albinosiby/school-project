"use client";
// Staff portal › Marks entry: the teacher's own mark sheets (exm_sheets where ownerId == staffId) grouped by exam cycle,
// with the entry grid of one sheet (exm_marks written exactly as the teacher app's MarksAdapter does) and "Submit sheet"
// (the only sheet transition a teacher may write). Mirrors mobile app/teacher/lib/modules/attendance marks screens.
import { useState } from "react";
import { ArrowLeft, CalendarDays, CheckCircle2, ClipboardList, FileClock, GraduationCap, Hourglass, Info, Lock, LockOpen, PencilLine, Undo2, Users } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Modal, ProgressBar, Select, Textarea, useToast } from "@/components/ui";
import { Callout, IconTile, Panel, PortalHeader, StatTile, Surface } from "@/components/portal/kit";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { entryLockedFor, entryUnlockedUntil, unlockRequestDoc, type UnlockRequest } from "@/features/exams/entryLock";
import { isSheetOpen, sheetStatusLabel, sheetTone, type Sheet } from "@/features/exams/sheets";
import { markError, markValue } from "@/features/exams/logic";
import type { Candidate, Cycle, Paper } from "@/features/exams/types";
import { classIdLabel } from "@/lib/academicStreams";
import { isoNow } from "../shared";
import { deletePortalDoc, setPortalDoc } from "../leave/writes";
import {
  MARK_STATUSES, MARK_TAGS, draftOf, legacyAllocations, markDocId, markDraftError, markEntryState, markTotal, maxTotalOf, numericComponents,
  sheetMarkDoc, sheetMarkPatch, sheetProgress, sheetRoster, sheetSubmitPatch, sheetSubmitProblem, type MarkDraft, type PortalMark, type StudentDoc,
} from "../exams";

type PaperRow = Paper & { sheetsOpened?: boolean };

export function MarksView() {
  const { staffId, teaching } = useStaffProfile();
  const sheetStore = useCollection<Sheet>("exm_sheets", teaching, [["ownerId", "==", staffId]]);
  // the query already carries the rules' ownerId filter; keep the same guard client-side
  const sheets = { ...sheetStore, rows: sheetStore.rows.filter((s) => s.ownerId === staffId) };
  const cycles = useCollection<Cycle>("exm_cycles", teaching);
  const papers = useCollection<PaperRow>("exm_papers", teaching);
  const unlocks = useCollection<UnlockRequest>("exm_unlock_requests", teaching && !!staffId, [["staffId", "==", staffId]]);
  const assignments = useCollection<{ id: string; teacherId?: string; classId?: string; subject?: string }>("assignments", teaching, [["teacherId", "==", staffId]]);
  const now = useNow();
  const [openId, setOpenId] = useState<string | null>(null);
  if (!teaching) return <EmptyState title="Only teachers enter marks" hint="Mark sheets are assigned to teaching staff by the exam office." />;

  const open = openId ? sheets.rows.find((s) => s.id === openId) : undefined;
  if (open) return <SheetEntry sheet={open} paper={papers.rows.find((p) => p.id === open.paperId)} cycle={cycles.rows.find((c) => c.id === open.cycleId)} unlockReq={unlocks.rows.find((u) => u.paperId === open.paperId && u.classId === open.classId)} onBack={() => setOpenId(null)} />;

  const groups = cycles.rows.map((cycle) => ({ cycle, sheets: sheets.rows.filter((s) => s.cycleId === cycle.id).sort((a, b) => `${a.subject} ${a.classLabel}`.localeCompare(`${b.subject} ${b.classLabel}`)) }))
    .filter((g) => g.sheets.length);
  const orphans = sheets.rows.filter((s) => !cycles.rows.some((c) => c.id === s.cycleId));
  const legacy = legacyAllocations(papers.rows, assignments.rows, sheets.rows, staffId);
  const label = (s: Sheet) => `${s.subject} · ${s.classLabel || classIdLabel(s.classId)}`;

  const openCount = sheets.rows.filter((x) => isSheetOpen(x.status)).length;
  const returned = sheets.rows.filter((x) => x.status === "Returned").length;
  return <div className="space-y-6">
    <PortalHeader title="Marks entry" icon={GraduationCap} tone="purple" eyebrow="Teaching" subtitle="Your mark sheets by exam. Enter every component or an attendance status, then submit the sheet to the exam office." />
    {sheets.ready && (sheets.rows.length > 0 || legacy.length > 0) && <section aria-label="Overview" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatTile label="Mark sheets" value={sheets.rows.length} icon={ClipboardList} />
      <StatTile label="Open for entry" value={openCount} icon={PencilLine} tone={openCount ? "warning" : "neutral"} />
      <StatTile label="Sent back to you" value={returned} icon={Undo2} tone={returned ? "danger" : "neutral"} />
      <StatTile label="Papers not opened" value={legacy.length} icon={FileClock} tone="neutral" />
    </section>}
    {!sheets.ready ? <Surface className="p-5"><p className="text-sm text-on-surface-variant">Loading…</p></Surface>
      : !sheets.rows.length && !legacy.length ? <Surface><div className="grid place-items-center pt-8"><IconTile icon={GraduationCap} tone="neutral" size={48} /></div><EmptyState title="No mark sheets yet" hint="Sheets appear here when the exam office opens marks entry for an exam you evaluate." /></Surface>
      : null}
    {[...groups, ...(orphans.length ? [{ cycle: undefined, sheets: orphans }] : [])].map(({ cycle, sheets: rows }) => (
      <Panel key={cycle?.id ?? "other"} title={cycle?.title ?? "Other exams"} icon={CalendarDays} tone="purple" subtitle={cycle ? `${cycle.start} – ${cycle.end}` : undefined}
        actions={<Badge>{rows.length} {rows.length === 1 ? "sheet" : "sheets"}</Badge>} bodyClassName="!px-3 !pb-3">
        <ul className="space-y-0.5">
          {rows.map((s) => {
            const pct = s.summary?.total ? Math.round((s.summary.entered * 100) / s.summary.total) : 0;
            const tone = s.status === "Returned" ? "danger" : isSheetOpen(s.status) ? "brand" : "success";
            return <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-surface-container-low sm:flex-nowrap">
              <IconTile icon={isSheetOpen(s.status) ? PencilLine : CheckCircle2} tone={tone} size={40} />
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate font-semibold">{label(s)}</p>
                <p className="text-xs text-on-surface-variant">{s.summary ? `${s.summary.entered} / ${s.summary.total} entered` : `${s.rosterIds.length} students`}{s.submittedAt ? ` · submitted ${s.submittedAt.slice(0, 16).replace("T", " ")}` : ""}</p>
                {s.summary && s.summary.total > 0 && <ProgressBar value={pct} tone={pct === 100 ? "success" : "brand"} className="mt-1.5 !h-1.5 max-w-56" />}
                {s.status === "Returned" && s.returnNote && <p className="mt-1.5 text-xs font-medium text-warning">Returned: {s.returnNote}</p>}
              </div>
              <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                {isSheetOpen(s.status) && entryLockedFor(papers.rows.find((p) => p.id === s.paperId), staffId, now) && <Badge tone="warning">Locked</Badge>}
                <Badge tone={sheetTone(s.status)}>{sheetStatusLabel[s.status]}</Badge>
                <Button size="sm" variant={isSheetOpen(s.status) ? "primary" : "outline"} aria-label={`Open ${label(s)}`} onClick={() => setOpenId(s.id)}>{isSheetOpen(s.status) ? "Enter marks" : "View"}</Button>
              </div>
            </li>;
          })}
        </ul>
      </Panel>
    ))}
    {legacy.length > 0 && (
      <Panel title="Awaiting sheet" icon={Hourglass} tone="neutral" subtitle="Papers you evaluate whose marks entry has not been opened yet." bodyClassName="!px-3 !pb-3">
        <ul className="space-y-0.5">
          {legacy.map((a) => (
            <li key={`${a.paperId}__${a.classId}`} className="flex items-center gap-3 rounded-md px-2 py-2.5">
              <IconTile icon={FileClock} tone="neutral" size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{a.subject} · {classIdLabel(a.classId)}</p>
                <p className="text-xs text-on-surface-variant">Marks entry opens when the office opens the sheet</p>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    )}
  </div>;
}

/** One numeric component cell: a blank or a whole number 0..max is saved on blur / Enter; anything else shows an error and is not saved. */
function MarkCell({ value, max, disabled, label, what, onCommit }: { value: number | null; max: number; disabled?: boolean; label: string; what: string; onCommit: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const shown = draft ?? (value === null ? "" : String(value));
  const commit = () => {
    if (draft === null) return;
    const e = markError(draft, max, what);
    if (e) return setErr(e);
    setErr(""); setDraft(null);
    const next = markValue(draft);
    if (next !== value) onCommit(next);
  };
  return <div>
    <Input aria-label={label} inputMode="numeric" disabled={disabled} value={shown} placeholder="--" aria-invalid={!!err || undefined} className="h-9 w-20 text-center tabular-nums"
      onChange={(e) => { setDraft(e.target.value); setErr(""); }} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    {err && <span className="mt-1 block text-xs text-error">{err}</span>}
  </div>;
}

function TextCell({ value, label, disabled, onCommit }: { value: string; label: string; disabled?: boolean; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft !== null && draft !== value) onCommit(draft); setDraft(null); };
  return <Input aria-label={label} disabled={disabled} value={draft ?? value} placeholder="Note" maxLength={2000} className="h-9 min-w-40"
    onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

function SheetEntry({ sheet, paper, cycle, unlockReq, onBack }: { sheet: Sheet; paper?: PaperRow; cycle?: Cycle; unlockReq?: UnlockRequest; onBack: () => void }) {
  const toast = useToast();
  const { user, staffId } = useStaffProfile();
  const uid = user?.id ?? "";
  const now = useNow();
  const sheets = useCollection<Sheet>("exm_sheets", true, [["ownerId", "==", staffId]]);
  const marks = useCollection<PortalMark>("exm_marks", true, [["teacherId", "==", staffId]]);
  const candidates = useCollection<Candidate>("exm_candidates");
  const students = useCollection<StudentDoc>("students");
  const [busy, setBusy] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [unlockErr, setUnlockErr] = useState("");

  const roster = sheetRoster(sheet, candidates.rows, students.rows);
  const byStudent = new Map(marks.rows.filter((m) => m.paperId === sheet.paperId && m.classId === sheet.classId).map((m) => [m.studentId, m]));
  const components = sheet.components;
  const numeric = numericComponents(components);
  const gradeOnly = components.mode === "grade";
  const sheetClosed = !isSheetOpen(sheet.status);
  // the rules dispatch a teacher's marks write to the sheet branch only when the paper is flagged (openEntry sets it)
  const paperFlagged = !paper || paper.sheetsOpened === true;
  const entryLocked = !sheetClosed && entryLockedFor(paper, staffId, now);
  const unlockUntil = !sheetClosed ? entryUnlockedUntil(paper, staffId, now) : 0;
  const readOnly = sheetClosed || !paperFlagged || entryLocked;
  const progress = sheetProgress(sheet, byStudent);
  const label = `${sheet.subject} · ${sheet.classLabel || classIdLabel(sheet.classId)}`;

  const save = async (studentId: string, patch: Partial<MarkDraft>) => {
    const existing = byStudent.get(studentId);
    const draft: MarkDraft = { ...draftOf(existing), ...patch };
    const problem = markDraftError(components, draft);
    if (problem) return toast(problem, "error");
    const now = new Date().toISOString();
    try {
      if (existing) await marks.update(existing.id, sheetMarkPatch(sheet, studentId, staffId, draft, now));
      else await marks.create({ id: markDocId(sheet.paperId, studentId), ...sheetMarkDoc(sheet, studentId, staffId, draft, now) });
    } catch (error) { toast(error instanceof Error && error.message ? error.message : "Could not save marks", "error"); }
  };
  const requestUnlock = async () => {
    const trimmed = unlockReason.trim();
    if (trimmed.length < 5) { setUnlockErr("Please enter at least 5 characters."); return; }
    setBusy(true);
    try {
      const docBody = unlockRequestDoc({
        staffId, cycleId: sheet.cycleId, paperId: sheet.paperId, classId: sheet.classId,
        classLabel: sheet.classLabel || classIdLabel(sheet.classId), subject: sheet.subject, examTitle: cycle?.title ?? "", reason: trimmed,
      });
      await setPortalDoc("exm_unlock_requests", docBody.id, { ...docBody, updatedAt: isoNow(), updatedBy: uid });
      toast("Unlock request sent to the principal");
      setUnlockOpen(false);
      setUnlockReason("");
    } catch { toast("Could not send the unlock request", "error"); }
    finally { setBusy(false); }
  };
  const withdrawUnlock = async () => {
    if (!unlockReq) return;
    setBusy(true);
    try { await deletePortalDoc("exm_unlock_requests", unlockReq.id); toast("Unlock request withdrawn"); }
    catch { toast("Could not withdraw the unlock request", "error"); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    const problem = sheetSubmitProblem(sheet, byStudent);
    if (problem) return toast(problem, "error");
    setBusy(true);
    try {
      await sheets.update(sheet.id, sheetSubmitPatch(staffId, new Date().toISOString()));
      toast(`${label} submitted`);
    } catch (error) { toast(error instanceof Error && error.message ? error.message : "Could not submit the sheet", "error"); }
    finally { setBusy(false); }
  };
  const stateBadge = (studentId: string) => {
    const state = markEntryState(components, byStudent.get(studentId));
    return state === "entered" ? <Badge tone="success">Entered</Badge> : state === "absent" ? <Badge tone="warning">{byStudent.get(studentId)?.status}</Badge>
      : state === "invalid" ? <Badge tone="danger">Out of range</Badge> : <Badge tone="neutral">Pending</Badge>;
  };

  const donePct = progress.total ? Math.round(((progress.entered + progress.absent) * 100) / progress.total) : 0;
  return <div className="space-y-6">
    <div>
      <button type="button" onClick={onBack} className="group mb-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full py-1 pr-3 text-sm font-semibold text-on-surface-variant transition-colors hover:text-secondary">
        <span className="grid size-7 place-items-center rounded-full border border-outline-variant bg-surface-container-lowest transition-colors group-hover:border-secondary/40"><ArrowLeft size={15} /></span>All sheets
      </button>
      <PortalHeader className="!mb-0" title={label} icon={GraduationCap} tone="purple" eyebrow="Marks entry"
        subtitle={`${cycle?.title ?? "Exam"}${paper?.date ? ` · ${paper.date}` : ""} · ${gradeOnly ? "Grade only" : numeric.map((c) => `${c.label} ${c.max}`).join(" / ")}`}
        actions={<>
          <Badge tone={sheetTone(sheet.status)}>{sheetStatusLabel[sheet.status]}</Badge>
          {!sheetClosed && <Button onClick={submit} disabled={busy || !paperFlagged || entryLocked}>Submit sheet</Button>}
        </>} />
    </div>
    {sheet.status === "Returned" && <Callout tone="warning" icon={Undo2} title="Returned for correction.">{sheet.returnNote?.trim() || "No note was added."}</Callout>}
    {sheetClosed && <Callout tone="neutral" icon={Info}>{sheet.status === "Submitted" ? "The sheet is read-only until the reviewer returns it to you." : "The exam office has closed this sheet."}</Callout>}
    {!paperFlagged && <Callout tone="neutral" icon={Info}>Marks entry opens when the office opens the sheet.</Callout>}
    {entryLocked && (
      <Callout tone="warning" icon={Lock} title="Marks entry locked after the last date."
        action={unlockReq?.status === "Pending"
          ? <Button size="sm" variant="outline" disabled={busy} onClick={withdrawUnlock}>Withdraw request</Button>
          : <Button size="sm" disabled={busy} onClick={() => { setUnlockReason(""); setUnlockErr(""); setUnlockOpen(true); }}>
              {unlockReq?.status === "Rejected" ? "Request unlock again" : "Request unlock"}
            </Button>}>
        {unlockReq?.status === "Pending"
          ? "Unlock request sent. Waiting for the principal's approval."
          : unlockReq?.status === "Rejected"
            ? `Previous request was rejected${unlockReq.decisionNote ? `: ${unlockReq.decisionNote}` : "."}`
            : `The last date for marks entry${cycle?.entryCloseDate ? ` (${cycle.entryCloseDate})` : ""} has passed.`}
      </Callout>
    )}
    {unlockUntil > 0 && (
      <Callout tone="brand" icon={LockOpen} title="Marks entry temporarily unlocked.">
        You can enter marks until {new Date(unlockUntil).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.
      </Callout>
    )}
    <Panel title="Students" icon={Users} subtitle={`${progress.entered} entered · ${progress.absent} absent · ${progress.pending} pending${progress.invalid ? ` · ${progress.invalid} out of range` : ""} of ${progress.total}`}
      actions={<span className="text-sm font-bold text-secondary tabular-nums">{donePct}%</span>} bodyClassName="!px-0 !pb-0">
      <div className="px-5 pb-4"><ProgressBar value={donePct} tone={donePct === 100 ? "success" : "brand"} /></div>
      <div className="portal-scroll overflow-x-auto border-t border-outline-variant/70">
      <table className="w-full border-collapse text-left text-sm">
        <thead><tr className="border-b border-outline-variant/70 bg-surface-container-low text-[11px] font-bold tracking-wide uppercase text-on-surface-variant">
          <th className="px-4 py-3">Student</th>
          {gradeOnly ? <th className="px-4 py-3">Grade</th> : numeric.map((c) => <th key={c.key} className="px-4 py-3">{c.label} (max {c.max})</th>)}
          {!gradeOnly && <th className="px-4 py-3">Total</th>}
          <th className="px-4 py-3">Attendance</th><th className="px-4 py-3">Tag</th><th className="px-4 py-3">Note</th><th className="px-4 py-3">State</th>
        </tr></thead>
        <tbody>
          {roster.map((r) => {
            const m = byStudent.get(r.studentId);
            const present = (m?.status ?? "Present") === "Present";
            const total = markTotal(m);
            return <tr key={r.studentId} className="border-b border-outline-variant/50 align-top transition-colors last:border-0 hover:bg-surface-container-low/60">
              <td className="px-4 py-2.5.5"><div className="font-semibold whitespace-nowrap">{r.name}</div><div className="text-xs whitespace-nowrap text-outline">{[r.roll, r.grn && `GRN ${r.grn}`].filter(Boolean).join(" · ")}</div></td>
              {gradeOnly ? <td className="px-4 py-2.5">
                <Select aria-label={`Grade for ${r.name}`} disabled={readOnly || !present} value={m?.gradeValue ?? ""} onChange={(e) => save(r.studentId, { gradeValue: e.target.value })}>
                  <option value="">Not entered</option>{components.gradeOptions.map((g) => <option key={g}>{g}</option>)}
                </Select></td>
                : numeric.map((c) => <td key={c.key} className="px-4 py-2">
                  <MarkCell label={`${c.label} marks for ${r.name}`} what={c.label} value={m?.[c.key] ?? null} max={c.max} disabled={readOnly || !present} onCommit={(v) => save(r.studentId, { [c.key]: v })} />
                </td>)}
              {!gradeOnly && <td className="px-4 py-2.5 whitespace-nowrap">{total === null ? <span className="text-outline">-- / {maxTotalOf(components)}</span> : <b>{total} / {maxTotalOf(components)}</b>}</td>}
              <td className="px-4 py-2.5"><Select aria-label={`Exam attendance for ${r.name}`} disabled={readOnly} value={m?.status ?? "Present"} onChange={(e) => save(r.studentId, { status: e.target.value })}>
                {MARK_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select></td>
              <td className="px-4 py-2.5"><Select aria-label={`Tag for ${r.name}`} disabled={readOnly} value={m?.tag ?? ""} onChange={(e) => save(r.studentId, { tag: e.target.value })}>
                <option value="">No tag</option>{MARK_TAGS.map((t) => <option key={t}>{t}</option>)}</Select></td>
              <td className="px-4 py-2.5"><TextCell label={`Note for ${r.name}`} value={m?.note ?? ""} disabled={readOnly} onCommit={(v) => save(r.studentId, { note: v })} /></td>
              <td className="px-4 py-2.5">{stateBadge(r.studentId)}</td>
            </tr>;
          })}
          {!roster.length && <tr><td colSpan={8}><EmptyState title="No students on this sheet" /></td></tr>}
        </tbody>
      </table>
      </div>
    </Panel>
    <Modal open={unlockOpen} onClose={() => setUnlockOpen(false)} title="Request marks entry unlock"
      subtitle={`${label}${cycle?.title ? ` · ${cycle.title}` : ""}`}
      footer={<><Button variant="ghost" onClick={() => setUnlockOpen(false)}>Cancel</Button><Button disabled={busy} onClick={requestUnlock}>{busy ? "Sending…" : "Send request"}</Button></>}>
      <Field label="Reason" required error={unlockErr} hint="5 to 500 characters">
        <Textarea rows={3} maxLength={500} value={unlockReason} onChange={(e) => { setUnlockReason(e.target.value); setUnlockErr(""); }} placeholder="Why you need to enter or edit marks after the last date" autoFocus />
      </Field>
    </Modal>
  </div>;
}
