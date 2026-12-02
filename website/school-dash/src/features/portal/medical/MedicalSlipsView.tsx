"use client";
// /me/medical-slips: the review queue of parents' medical leave requests in the teacher's classes
// (medical_slips_screen.dart + leave_slip_screen.dart): To review / Clarification asked / Decided, the slip file in a
// preview, and Approve, Reject (with a reason) or Ask to clarify (the question reaches the parent as the decision note).
// Approving makes the server mark the student's Absent entries on the leave's dates Excused (functions/leaveExcuse.js).
// Only the class teacher may decide (rules: student_leaves decisions need classTeacherOf); other teachers see the slips.
import { useState } from "react";
import { CalendarRange, Check, CheckCircle2, ClipboardCheck, ExternalLink, FileText, HelpCircle, Image as ImageIcon, Inbox, Info, Lock, Stethoscope, Users, X } from "lucide-react";
import { Avatar, Badge, Button, EmptyState, Field, LoadingSkeleton, Modal, Textarea, useToast, type Tone } from "@/components/ui";
import { Callout, IconTile, PortalHeader, PortalTabs, StatTile, Surface } from "@/components/portal/kit";
import { EmptyBlock, chip, outlineLink } from "../behaviour/bits";
import { cn } from "@/lib/cn";
import { studentClassId } from "@/features/ops/shared";
import { classIdLabel } from "../teaching";
import { useMedicalSlips } from "./useMedicalSlips";
import {
  NOTE_MAX, STATUS_LABEL, actionNoteError, decisionPatch, dayLabel, excusedLabel, isImageFile, isPdfFile, overlayDoc, queues, rangeLabel, studentTotals,
  type Action, type Queue, type Slip, type SlipStatus,
} from "./logic";

const STATUS_TONE: Record<SlipStatus, Tone> = { Pending: "warning", Clarify: "info", Approved: "success", Rejected: "danger" };
const ACTION: Record<Action, { title: string; button: string; label: string; hint: string; done: string }> = {
  approve: { title: "Approve medical leave", button: "Approve", label: "Note to the parent", hint: "Optional. Shown with the decision in the parent app. The student's absences on these dates will be marked Excused.", done: "Medical leave approved. Absences on these dates will show as Excused." },
  reject: { title: "Reject medical slip", button: "Reject slip", label: "Reason for rejecting", hint: "Shared with the parent.", done: "Slip rejected" },
  clarify: { title: "Ask the parent to clarify", button: "Send question", label: "What should the parent clarify?", hint: "The request stays pending; the parent sees this note on the request.", done: "Clarification requested from the parent" },
};

export function MedicalSlipsView({ classId: wantClass, studentId: wantStudent }: { classId?: string; studentId?: string }) {
  const m = useMedicalSlips();
  const toast = useToast();
  const [classId, setClassId] = useState(wantClass ?? "");
  const [studentId, setStudentId] = useState(wantStudent ?? "");
  const [tab, setTab] = useState<Queue | null>(null);
  const [preview, setPreview] = useState<Slip | null>(null);
  const [act, setAct] = useState<{ slip: Slip; action: Action } | null>(null);

  if (!m.data.teaching) return <EmptyBlock icon={Stethoscope} title="Only teachers review medical slips" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!m.ready) return <LoadingSkeleton variant="table" label="Loading medical slips…" />;
  if (!m.data.classIds.length) return <EmptyBlock icon={Users} title="No classes yet" hint="Medical slips of your classes appear here once the school assigns you to one." />;

  const cls = m.data.classIds.includes(classId) ? classId : "";
  const inClass = m.slips.filter((s) => !cls || s.classId === cls);
  const student = studentId ? m.data.students.find((s) => s.id === studentId) : undefined;
  const scoped = student ? inClass.filter((s) => s.studentId === student.id) : inClass;
  const q = queues(scoped);
  const current: Queue = tab ?? (q.review.length ? "review" : q.clarify.length ? "clarify" : q.decided.length ? "decided" : "review");
  const list = q[current];
  const usedClasses = m.data.classIds.filter((id) => m.slips.some((s) => s.classId === id));
  const nameOf = (s: Slip) => m.data.students.find((x) => x.id === s.studentId)?.name || s.name || "Unknown student";
  const canDecide = (s: Slip) => m.data.isClassTeacher(s.classId);
  const toDecide = m.slips.filter((s) => (s.status === "Pending" || s.status === "Clarify") && canDecide(s)).length;

  async function decide(slip: Slip, action: Action, note: string) {
    await m.leaves.update(slip.id, decisionPatch(action, note, m.data.staffId) as Partial<Slip["raw"]>);
    const over = overlayDoc(action, m.data.staffId, m.state.rows.find((o) => o.id === slip.id));
    if (over) await m.state.create({ id: slip.id, ...over });
    toast(ACTION[action].done);
    setAct(null);
  }

  const approved = scoped.filter((s) => s.status === "Approved").length;

  return <div className="space-y-6">
    <PortalHeader title="Medical slips" icon={Stethoscope} tone="danger" eyebrow="Students & parents" subtitle={toDecide ? `${toDecide} waiting for your decision` : "Nothing waiting for your decision"} />

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="Need your decision" value={toDecide} icon={ClipboardCheck} tone={toDecide ? "warning" : "neutral"} />
      <StatTile label="In the queue" value={q.review.length} icon={Inbox} tone="brand" />
      <StatTile label="Questions open" value={q.clarify.length} icon={HelpCircle} tone="purple" />
      <StatTile label="Approved" value={approved} icon={CheckCircle2} tone="success" />
    </div>

    {usedClasses.length > 1 && !student && <div role="group" aria-label="Class" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {[["", "All classes"], ...usedClasses.map((id) => [id, `Class ${classIdLabel(id)}`])].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={cls === id} className={chip(cls === id)} onClick={() => { setClassId(id!); setTab(null); }}>{label}</button>)}
    </div>}

    {student && <StudentCard name={student.name} classLabel={classIdLabel(scoped[0]?.classId || studentClassId(student))} roll={student.roll} slips={scoped} onClear={() => { setStudentId(""); setTab(null); }} />}

    <PortalTabs label="Slip queue" items={[{ id: "review", label: "To review", count: q.review.length }, { id: "clarify", label: "Clarification asked", count: q.clarify.length }, { id: "decided", label: "Decided", count: q.decided.length }]}
      value={current} onChange={(t) => setTab(t)} />

    {!list.length ? <EmptyBlock icon={current === "decided" ? CheckCircle2 : current === "clarify" ? HelpCircle : Stethoscope} title={current === "decided" ? "No decided slips" : current === "clarify" ? "No open questions" : "No slips to review"}
      hint={current === "review" ? "Medical leave requests parents send from the app appear here." : undefined} />
      : <ul className="grid gap-3 lg:grid-cols-2" aria-label="Medical slips">{list.map((s) => <li key={s.id} className="min-w-0">
        <SlipCard s={s} name={nameOf(s)} canDecide={canDecide(s)} onPreview={() => setPreview(s)} onAct={(action) => setAct({ slip: s, action })} />
      </li>)}</ul>}

    <Callout icon={Info} className="!items-start text-xs">
      <p>Approving notifies the parent and changes the student’s Absent marks on the leave’s dates to Excused in the submitted registers; the parent app shows them as excused. If the approval is undone (the request goes back to pending or is rejected), those marks go back to Absent, unless a teacher has changed them since. Excused days still count as not attended.</p>
    </Callout>

    {preview && <PreviewDialog s={preview} name={nameOf(preview)} onClose={() => setPreview(null)} />}
    {act && <ActionDialog key={`${act.slip.id}/${act.action}`} slip={act.slip} name={nameOf(act.slip)} action={act.action} onClose={() => setAct(null)} onConfirm={decide} />}
  </div>;
}

function StudentCard({ name, classLabel, roll, slips, onClear }: { name: string; classLabel: string; roll?: number | string; slips: Slip[]; onClear: () => void }) {
  const t = studentTotals(slips);
  return <Surface className="p-4 sm:p-5">
    <div className="flex items-center gap-3">
      <Avatar name={name} size={48} />
      <div className="min-w-0 flex-1"><p className="truncate font-bold">{name}</p><p className="text-xs text-on-surface-variant">Class {classLabel} · Roll {roll ?? "—"}</p></div>
      <Button size="sm" variant="outline" className="!rounded-full" onClick={onClear}>All students</Button>
    </div>
    <dl className="mt-4 grid grid-cols-3 gap-2.5 text-center" role="group" aria-label="Medical leave days">
      {([["Total taken", t.taken, "bg-info-container", "text-secondary"], ["Pending", t.pending, "bg-warning-container", "text-warning"], ["Verified", t.verified, "bg-success-container", "text-success"]] as const).map(([l, v, bg, tone]) =>
        <div key={l} className={cn("rounded-lg px-2 py-2.5", v ? bg : "bg-surface-container-low")}><dd className={cn("text-xl font-extrabold tabular-nums", v ? tone : "")}>{v}</dd><dt className="text-[11px] font-medium text-on-surface-variant">{l} · days</dt></div>)}
    </dl>
  </Surface>;
}

function SlipCard({ s, name, canDecide, onPreview, onAct }: { s: Slip; name: string; canDecide: boolean; onPreview: () => void; onAct: (a: Action) => void }) {
  const open = s.status === "Pending" || s.status === "Clarify";
  const image = !!s.file && isImageFile(s.file);
  return <article aria-label={`Medical slip of ${name}`} className="flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card">
    <div className="flex items-start gap-3">
      <Avatar name={name} size={42} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{name}</p>
        <p className="text-xs text-on-surface-variant">Class {classIdLabel(s.classId)}{s.uploadedAt ? ` · sent ${dayLabel(s.uploadedAt)}` : ""}</p>
      </div>
      <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
    </div>
    <p className="mt-3 line-clamp-2 font-semibold">{s.title}</p>
    {s.clinic && <p className="text-xs text-on-surface-variant">{s.clinic}</p>}
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <div className="flex min-w-0 items-center gap-2.5 rounded-md bg-info-container/60 px-3 py-2 text-sm">
        <IconTile icon={CalendarRange} size={30} />
        <span className="min-w-0"><span className="block truncate"><span className="font-semibold">{rangeLabel(s.from, s.to)}</span><span className="ml-1 text-xs text-on-surface-variant">· {s.days} {s.days === 1 ? "day" : "days"}</span></span></span>
      </div>
      <button type="button" onClick={onPreview} aria-label={`View slip of ${name}`}
        className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-md border border-outline-variant/80 px-3 py-2 text-left transition hover:border-secondary/50 hover:bg-surface-container-low">
        <IconTile icon={image ? ImageIcon : FileText} tone={image ? "brand" : "danger"} size={30} />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-secondary">View slip</span><span className="block truncate text-xs text-on-surface-variant">{s.file?.name ?? "No file attached"}</span></span>
      </button>
    </div>
    <p className="mt-2.5 text-xs text-on-surface-variant">From {s.uploader}</p>
    {s.note && <p className={cn("mt-2 rounded-md px-3 py-2 text-sm", s.status === "Rejected" ? "bg-error-container/60" : s.status === "Clarify" ? "bg-[#EDE9FE]/70" : "bg-surface-container-low")}>
      <span className="font-semibold">{s.status === "Clarify" ? "Your question: " : s.status === "Pending" ? "Note: " : "Decision note: "}</span>{s.note}</p>}
    <div aria-hidden className="min-h-3 flex-1" />
    <div className="border-t border-outline-variant/60 pt-3">
      {open && canDecide ? <div className="flex flex-wrap gap-2">
        <Button size="sm" className="flex-1 !rounded-full" onClick={() => onAct("approve")} aria-label={`Approve slip of ${name}`}><Check size={14} />Approve</Button>
        <Button size="sm" variant="outline" className="!rounded-full" onClick={() => onAct("clarify")} aria-label={`Ask to clarify slip of ${name}`}><HelpCircle size={14} />Clarify</Button>
        <Button size="sm" variant="outline" className="!rounded-full text-error" onClick={() => onAct("reject")} aria-label={`Reject slip of ${name}`}><X size={14} />Reject</Button>
      </div> : open ? <p className="flex items-center gap-1.5 text-xs text-on-surface-variant"><Lock size={12} />Only the class teacher can decide this slip.</p>
        : <p className="text-xs text-on-surface-variant">{s.status} {s.decidedAt ? `on ${dayLabel(s.decidedAt.slice(0, 10))}` : ""}{excusedLabel(s) ? ` · ${excusedLabel(s)}` : ""}</p>}
    </div>
  </article>;
}

function PreviewDialog({ s, name, onClose }: { s: Slip; name: string; onClose: () => void }) {
  const f = s.file;
  return <Modal open onClose={onClose} title="Medical slip" subtitle={`${name} · ${rangeLabel(s.from, s.to)}`} width="max-w-3xl"
    footer={f?.url ? <a href={f.url} target="_blank" rel="noreferrer" className={outlineLink}><ExternalLink size={16} />Open in a new tab</a> : undefined}>
    {!f ? <EmptyState title="No file attached" hint="The parent sent this request without a medical certificate. Ask them to clarify if you need one." />
      : !f.url ? <div className="flex items-start gap-3 rounded-lg bg-warning-container/40 p-4 text-sm">
        <Stethoscope size={18} className="mt-0.5 shrink-0 text-warning" />
        <p>This request carries only the file name <span className="font-semibold">“{f.name}”</span> (it was sent from an older parent app that did not upload the file), so there is nothing to preview. Ask the parent to clarify or to show the certificate if you need to see it.</p>
      </div>
        : isImageFile(f) ? // eslint-disable-next-line @next/next/no-img-element -- a signed Storage URL, not a static asset
        <img src={f.url} alt={`Medical slip: ${f.name}`} className="mx-auto max-h-[65vh] w-auto rounded-lg object-contain" />
          : isPdfFile(f) ? <iframe src={f.url} title={`Medical slip: ${f.name}`} className="h-[65vh] w-full rounded-lg border border-outline-variant" />
            : <p className="text-sm">This file type cannot be previewed here. Use “Open in a new tab”.</p>}
    {s.reason && <p className="mt-4 text-sm"><span className="font-semibold">Reason given: </span>{s.reason}</p>}
  </Modal>;
}

function ActionDialog({ slip, name, action, onClose, onConfirm }: { slip: Slip; name: string; action: Action; onClose: () => void; onConfirm: (s: Slip, a: Action, note: string) => Promise<void> }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const a = ACTION[action];
  async function go() {
    const e = actionNoteError(action, note);
    if (e) { setErr(e); return; }
    setBusy(true);
    try { await onConfirm(slip, action, note); }
    catch { toast("Could not save the decision. Only the class teacher can decide; try again.", "error"); setBusy(false); }
  }
  return <Modal open onClose={onClose} title={a.title} subtitle={`${name} · ${rangeLabel(slip.from, slip.to)} · ${slip.days} ${slip.days === 1 ? "day" : "days"}`}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={action === "reject" ? "danger" : "primary"} disabled={busy} onClick={() => void go()}>{a.button}</Button></>}>
    <Field label={a.label} required={action !== "approve"} hint={`${a.hint} ${note.length} / ${NOTE_MAX}`} error={err || undefined}>
      <Textarea value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder={action === "clarify" ? "e.g. Please send the doctor’s certificate with the dates." : ""} />
    </Field>
  </Modal>;
}
