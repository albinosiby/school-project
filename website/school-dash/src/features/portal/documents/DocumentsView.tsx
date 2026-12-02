"use client";
// /me/documents: documents the teacher asks a student's guardians for (documents_screen.dart + the Request Document
// sheet), per class and optionally one student: open requests by due day (overdue first), received ones, and the
// roster with what each student still owes. Requests reach the parent app (functions/classShare.js); the guardian's
// upload shows here, and the teacher marks it received (the app's vault entry is added), asks again or cancels.
import { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, FilePlus2, FileText, FolderOpen, Hourglass, Inbox, Info, Paperclip, RotateCcw, Users, X } from "lucide-react";
import { Avatar, Badge, Button, Field, Input, LoadingSkeleton, Modal, Select, Switch, Textarea, useToast, type Tone } from "@/components/ui";
import { Callout, IconTile, Panel, PortalHeader, PortalTabs, StatTile, TONE, type PortalTone } from "@/components/portal/kit";
import { EmptyBlock, chip } from "../behaviour/bits";
import { cn } from "@/lib/cn";
import { studentClassId } from "@/features/ops/shared";
import { useCollection } from "@/lib/useCollection";
import { classIdLabel, classRoster, todayIso, useTeachingData, type StudentDoc } from "../teaching";
import {
  ASK_AGAIN_MAX, DOC_OPTIONS, NOTE_MAX, OTHER, PRIORITIES, STATE_LABEL, askAgainPatch, dateLabel, uploadedFiles, validateAskAgain, docState, docSummary, emptyRequest, newId, openByStudent, ownRequests, receivedPatch,
  requestDoc, sortRequests, validateRequest, vaultDoc, type DocRequest, type DocState, type RequestDraft, type RequestErrors, type StudentDocument,
} from "./logic";

type Tab = "open" | "received" | "students";
const STATE_TONE: Record<DocState, Tone> = { pending: "warning", overdue: "danger", submitted: "info", reupload: "warning", received: "success" };

export function DocumentsView({ classId: wantClass, studentId: wantStudent }: { classId?: string; studentId?: string }) {
  const data = useTeachingData();
  const mine = [["teacherId", "==", data.staffId]] as const;
  const reqs = useCollection<DocRequest>("cl_doc_requests", data.teaching, mine);
  const vault = useCollection<StudentDocument>("cl_documents", data.teaching, mine);
  const toast = useToast();
  const today = todayIso();
  const known = wantStudent ? data.students.find((s) => s.id === wantStudent) : undefined;
  const [picked, setPicked] = useState((known ? studentClassId(known) : "") || wantClass || "");
  const [studentId, setStudentId] = useState(wantStudent ?? "");
  const [tab, setTab] = useState<Tab>("open");
  const [form, setForm] = useState<RequestDraft | null>(null);
  const [cancel, setCancel] = useState<DocRequest | null>(null);
  const [again, setAgain] = useState<DocRequest | null>(null);
  const [busy, setBusy] = useState("");
  const all = useMemo(() => ownRequests(reqs.rows, data.staffId), [reqs.rows, data.staffId]);

  if (!data.teaching) return <EmptyBlock icon={FolderOpen} title="Only teachers request documents" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!data.ready || !reqs.ready || !vault.ready) return <LoadingSkeleton variant="table" label="Loading document requests…" />;
  if (!data.classIds.length) return <EmptyBlock icon={Users} title="No classes yet" hint="Your classes appear here once the school assigns you to one." />;

  const homeClass = data.classes.find((c) => c.classTeacherId === data.staffId && data.classIds.includes(c.id))?.id ?? data.classIds[0]!;
  const classId = data.classIds.includes(picked) ? picked : homeClass;
  const roster = classRoster(data.students, classId);
  const student = studentId ? roster.find((s) => s.id === studentId) : undefined;
  const nameOf = (id: string) => data.students.find((s) => s.id === id)?.name ?? "Unknown student";
  const inScope = all.filter((r) => (student ? r.studentId === student.id : roster.some((s) => s.id === r.studentId)));
  const { open, done } = sortRequests(inScope);
  const sum = docSummary(inScope, today);
  const owed = openByStudent(all);

  async function send(d: RequestDraft) {
    setBusy("form");
    try {
      await reqs.create({ id: newId("dr"), ...requestDoc(d, data.staffId) });
      toast(`Request for ${requestDoc(d, data.staffId).doc} sent to the parent app`);
      setForm(null); setTab("open");
    } catch { toast("Could not save the request. Try again.", "error"); }
    finally { setBusy(""); }
  }
  async function received(r: DocRequest) {
    setBusy(r.id);
    try {
      await reqs.update(r.id, receivedPatch());
      await vault.create({ id: newId("doc"), ...vaultDoc(r, data.staffId) });
      toast(`${r.doc} received`);
    } catch { toast("Could not update the request. Try again.", "error"); }
    finally { setBusy(""); }
  }
  async function askAgain(r: DocRequest, note: string) {
    setBusy(r.id);
    try { await reqs.update(r.id, askAgainPatch(note)); toast(`Asked for ${r.doc} again`); setAgain(null); }
    catch { toast("Could not update the request. Try again.", "error"); }
    finally { setBusy(""); }
  }
  async function remove() {
    if (!cancel) return;
    setBusy(cancel.id);
    try { await reqs.remove(cancel.id); toast("Request cancelled"); setCancel(null); }
    catch { toast("Could not cancel the request. Try again.", "error"); }
    finally { setBusy(""); }
  }

  return <div className="space-y-6">
    <PortalHeader title="Document requests" icon={FolderOpen} eyebrow="Students & parents"
      subtitle={`Class ${classIdLabel(classId)} · ${roster.length} students${student ? ` · ${student.name}` : ""}`}
      actions={<Button className="!rounded-full" onClick={() => setForm(emptyRequest(student?.id ?? roster[0]?.id ?? "", today))} disabled={!roster.length}><FilePlus2 size={16} />Request document</Button>} />

    {(data.classIds.length > 1 || student) && <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {data.classIds.length > 1 && <div role="group" aria-label="Class" className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {data.classIds.map((id) => <button key={id} type="button" aria-pressed={classId === id} className={chip(classId === id)} onClick={() => { setPicked(id); setStudentId(""); }}>Class {classIdLabel(id)}</button>)}
      </div>}
      {student && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-on-surface-variant">Showing</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-info-container py-1 pr-1 pl-3 font-semibold text-secondary ring-1 ring-secondary/15">
          {student.name}
          <button type="button" aria-label="Show the whole class" onClick={() => setStudentId("")} className="grid size-6 cursor-pointer place-items-center rounded-full hover:bg-secondary/10"><X size={14} /></button>
        </span>
      </div>}
    </div>}

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Summary">
      <StatTile label="To check" value={sum.uploaded} icon={Inbox} tone={sum.uploaded ? "brand" : "neutral"} valueClassName={sum.uploaded ? "!text-secondary" : undefined} />
      <StatTile label="Pending" value={sum.pending} icon={Hourglass} tone={sum.pending ? "warning" : "neutral"} valueClassName={sum.pending ? "!text-warning" : undefined} />
      <StatTile label="Overdue" value={sum.overdue} icon={AlertTriangle} tone={sum.overdue ? "danger" : "neutral"} valueClassName={sum.overdue ? "!text-error" : undefined} />
      <StatTile label="Received" value={sum.received} icon={CheckCircle2} tone={sum.received ? "success" : "neutral"} valueClassName={sum.received ? "!text-success" : undefined} />
    </div>

    <Callout icon={Info} className="text-xs">
      Each request appears in the parent app, where the guardians can upload a photo or PDF. Check the upload here, then mark it received or ask again.
    </Callout>

    <PortalTabs label="Requests" items={[{ id: "open", label: "Open", icon: Hourglass, count: open.length }, { id: "received", label: "Received", icon: CheckCircle2, count: done.length }, ...(student ? [] : [{ id: "students" as Tab, label: "Students", icon: Users, count: roster.length }])]}
      value={student && tab === "students" ? "open" : tab} onChange={(t) => setTab(t)} />

    {(tab === "open" || (student && tab === "students")) && (!open.length
      ? <EmptyBlock icon={FileText} title="No open requests" hint="Use Request document to ask the guardians for one." />
      : <ul className="grid gap-3 lg:grid-cols-2" aria-label="Open requests">{open.map((r) => <li key={r.id} className="min-w-0">
        <RequestCard r={r} name={nameOf(r.studentId)} today={today} busy={busy === r.id} onReceived={() => void received(r)} onAskAgain={() => setAgain(r)} onCancel={() => setCancel(r)} />
      </li>)}</ul>)}

    {tab === "received" && (!done.length ? <EmptyBlock icon={CheckCircle2} title="Nothing received yet" hint="Documents you mark received are listed here." />
      : <ul className="grid gap-3 lg:grid-cols-2" aria-label="Received documents">{done.map((r) => <li key={r.id} className="min-w-0"><RequestCard r={r} name={nameOf(r.studentId)} today={today} busy={false} /></li>)}</ul>)}

    {tab === "students" && !student && <Panel title="Class roster" icon={Users} subtitle="What each student still owes" bodyClassName="!px-2 !pb-2">
      <ul className="divide-y divide-outline-variant/60" aria-label="Students">
        {roster.map((s) => { const n = owed.get(s.id) ?? 0; return <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-md px-3 py-3 transition-colors hover:bg-surface-container-low">
          <Avatar name={s.name} size={38} />
          <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => { setStudentId(s.id); setTab("open"); }}>
            <p className="truncate font-semibold hover:text-secondary">{s.name}</p><p className="text-xs text-on-surface-variant">Roll {s.roll ?? "—"}</p>
          </button>
          {n > 0 ? <Badge tone="warning">{n} open</Badge> : <Badge tone="success">Nothing due</Badge>}
          <Button size="sm" variant="outline" className="!rounded-full" aria-label={`Request a document from ${s.name}`} onClick={() => setForm(emptyRequest(s.id, today))}><FilePlus2 size={14} />Request</Button>
        </li>; })}
        {!roster.length && <li><EmptyBlock card={false} icon={Users} title="No students in this class" /></li>}
      </ul>
    </Panel>}

    {form && <RequestDialog draft={form} roster={roster} classLabel={classIdLabel(classId)} today={today} open={all} busy={busy === "form"} onClose={() => setForm(null)} onSend={(d) => void send(d)} />}

    {again && <AskAgainDialog r={again} name={nameOf(again.studentId)} busy={busy === again.id} onClose={() => setAgain(null)} onSend={(note) => void askAgain(again, note)} />}

    <Modal open={!!cancel} onClose={() => setCancel(null)} title="Cancel request?" subtitle={cancel ? `${cancel.doc} · ${nameOf(cancel.studentId)}` : undefined}
      footer={<><Button variant="outline" onClick={() => setCancel(null)}>Keep</Button><Button variant="danger" disabled={!!busy} onClick={() => void remove()}>Cancel request</Button></>}>
      <p className="text-sm">The request is removed from your list and from the parent app.</p>
    </Modal>
  </div>;
}

function RequestCard({ r, name, today, busy, onReceived, onAskAgain, onCancel }: {
  r: DocRequest; name: string; today: string; busy: boolean; onReceived?: () => void; onAskAgain?: () => void; onCancel?: () => void;
}) {
  const state = docState(r, today);
  const files = uploadedFiles(r);
  const tone: PortalTone = state === "received" ? "success" : state === "overdue" ? "danger" : state === "submitted" ? "brand" : "warning";
  return <article aria-label={`${r.doc} for ${name}`} className={cn("relative flex h-full flex-col overflow-hidden rounded-lg border bg-surface-container-lowest p-4 pl-5 shadow-card",
    state === "overdue" ? "border-error/30" : "border-outline-variant/80")}>
    <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", TONE[tone].solid)} />
    <div className="flex items-start gap-3">
      <IconTile icon={state === "received" ? CheckCircle2 : state === "submitted" ? Inbox : FileText} tone={tone} size={42} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{r.doc}</p>
        <p className="truncate text-sm text-on-surface-variant">{name}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
          {state !== "received" && state !== "submitted" && <Badge><CalendarClock size={12} />Due {dateLabel(r.due)}</Badge>}
          {state === "submitted" && r.submission?.submittedAt && <Badge>On {dateLabel(r.submission.submittedAt)}</Badge>}
          {state === "received" && r.receivedAt && <Badge>On {dateLabel(r.receivedAt)}</Badge>}
          {r.priority === "Urgent" && state !== "received" && <Badge tone="danger">Urgent</Badge>}
        </div>
      </div>
    </div>
    {r.note && <p className="mt-3 rounded-md bg-surface-container-low px-3 py-2 text-sm text-on-surface-variant">“{r.note}”</p>}
    {state === "reupload" && r.reuploadNote && <p className="mt-2 rounded-md bg-warning-container px-3 py-2 text-sm text-warning">Asked again: {r.reuploadNote}</p>}
    {files.length > 0 && <div className="mt-3 space-y-1.5" aria-label={`Uploaded files for ${r.doc}`} role="group">
      {files.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className="flex max-w-full items-center gap-2 rounded-md border border-secondary/20 bg-info-container/60 px-3 py-2 text-sm font-medium text-secondary hover:bg-info-container"><Paperclip size={14} className="shrink-0" /><span className="truncate">{f.name}</span></a>)}
      {r.submission?.note && <p className="text-sm text-on-surface-variant">Guardian: “{r.submission.note}”</p>}
    </div>}
    {state !== "received" && onReceived && <>
      <div aria-hidden className="min-h-3 flex-1" />
      <div className="flex flex-wrap gap-2 border-t border-outline-variant/60 pt-3">
        <Button size="sm" variant="outline" className="!rounded-full" disabled={busy} onClick={onReceived} aria-label={`Mark ${r.doc} received for ${name}`}><CheckCircle2 size={14} />Mark received</Button>
        {state === "submitted" && onAskAgain && <Button size="sm" variant="ghost" className="!rounded-full" disabled={busy} onClick={onAskAgain} aria-label={`Ask again for ${r.doc} from ${name}`}><RotateCcw size={14} />Ask again</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel} aria-label={`Cancel ${r.doc} request for ${name}`} className="!rounded-full text-error"><X size={14} />Cancel</Button>
      </div>
    </>}
  </article>;
}

function RequestDialog({ draft, roster, classLabel, today, open, busy, onClose, onSend }: {
  draft: RequestDraft; roster: StudentDoc[]; classLabel: string; today: string; open: DocRequest[]; busy: boolean; onClose: () => void; onSend: (d: RequestDraft) => void;
}) {
  const [d, setD] = useState(draft);
  const [errors, setErrors] = useState<RequestErrors>({});
  const set = (patch: Partial<RequestDraft>) => { setD((x) => ({ ...x, ...patch })); setErrors({}); };
  const sub = DOC_OPTIONS.find(([t]) => t === d.doc)?.[1];
  const submit = () => { const e = validateRequest(d, today, open); setErrors(e); if (!Object.keys(e).length) onSend(d); };
  return <Modal open onClose={onClose} title="Request document" subtitle={`Class ${classLabel}`}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={submit}><FilePlus2 size={16} />Save request</Button></>}>
    <div className="space-y-4">
      <Field label="Student" required error={errors.studentId}>
        <Select value={d.studentId} onChange={(e) => set({ studentId: e.target.value })}>{roster.map((s) => <option key={s.id} value={s.id}>{s.name} · Roll {s.roll ?? "—"}</option>)}</Select>
      </Field>
      <Field label="Document" required hint={sub}>
        <Select value={d.doc} onChange={(e) => set({ doc: e.target.value })}>{[...DOC_OPTIONS.map(([t]) => t), OTHER].map((t) => <option key={t}>{t}</option>)}</Select>
      </Field>
      {d.doc === OTHER && <Field label="Document name" required error={errors.other}><Input value={d.other} maxLength={80} onChange={(e) => set({ other: e.target.value })} placeholder="e.g. Bonafide certificate" /></Field>}
      {d.doc !== OTHER && errors.other && <p className="-mt-2 text-xs text-error">{errors.other}</p>}
      <Field label="Due date" required error={errors.due}><Input type="date" value={d.due} min={today} onChange={(e) => set({ due: e.target.value })} /></Field>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-on-surface-variant">Priority</p>
        <div className="inline-flex rounded-[14px] border border-outline-variant/80 bg-surface-container p-1" role="radiogroup" aria-label="Priority">
          {PRIORITIES.map((p) => <button key={p} type="button" role="radio" aria-checked={d.priority === p} onClick={() => set({ priority: p })}
            className={cn("cursor-pointer rounded-[10px] px-4 py-1.5 text-sm font-semibold transition", d.priority === p ? (p === "Urgent" ? "bg-error text-on-error shadow-sm" : "bg-surface-container-lowest text-secondary shadow-[0_1px_3px_rgb(15_23_42/0.12)]") : "text-on-surface-variant")}>{p}</button>)}
        </div>
      </div>
      <Field label="Note to the guardians" hint={`Optional · ${d.note.length} / ${NOTE_MAX}`} error={errors.note}><Textarea value={d.note} onChange={(e) => set({ note: e.target.value })} placeholder="Add a short instruction…" /></Field>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Notify the guardians</p><p className="text-xs text-on-surface-variant">Sends a notification to the parent app. The request is listed there either way.</p></div>
        <Switch checked={d.notify} onChange={(v) => set({ notify: v })} label="Notify the guardians" />
      </div>
    </div>
  </Modal>;
}

function AskAgainDialog({ r, name, busy, onClose, onSend }: { r: DocRequest; name: string; busy: boolean; onClose: () => void; onSend: (note: string) => void }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const submit = () => { const e = validateAskAgain(note); setErr(e); if (!e) onSend(note); };
  return <Modal open onClose={onClose} title="Ask again" subtitle={`${r.doc} · ${name}`}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={submit}><RotateCcw size={16} />Ask again</Button></>}>
    <Field label="What needs to change" required error={err || undefined} hint={`${note.length} / ${ASK_AGAIN_MAX} · shown to the guardians`}>
      <Textarea value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder="e.g. The photo is blurry; please scan both sides" />
    </Field>
  </Modal>;
}
