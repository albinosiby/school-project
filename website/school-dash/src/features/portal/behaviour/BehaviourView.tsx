"use client";
// /me/behaviour: the teacher's conduct records of one class, optionally one student (behaviour_screen.dart): the weekly
// conduct pulse, All / Praise / Guidance flags / Pastoral notes, a search over student, roll, badge and note, newest or
// oldest first. A record can be sent to the parent app ("Notify parent", the server copies it to par_behaviour and
// notifies the guardians), taken back from it, or deleted (which also removes the parents' copy); "New log" opens the form.
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDownUp, EyeOff, Flag, MailCheck, Paperclip, Plus, Search, Send, ShieldCheck, Smile, Star, StickyNote, Trash2, Users, X, type LucideIcon } from "lucide-react";
import { Avatar, Badge, Button, LoadingSkeleton, Modal, SearchBox, useToast, type Tone } from "@/components/ui";
import { Hero, IconTile, PortalHeader, PortalTabs, Surface, type PortalTone } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { studentClassId } from "@/features/ops/shared";
import { classIdLabel } from "../teaching";
import { useBehaviour } from "./useBehaviour";
import { EmptyBlock, chip, primaryLink } from "./bits";
import { KIND_LABEL, agoLabel, conductPulse, rollTag, shareLabel, statusFor, timeline, type BehaviourLog, type Student, type Tab } from "./logic";

export const KIND_TONE: Record<string, Tone> = { praise: "brand", flag: "warning", note: "neutral" };
const KIND_PTONE: Record<string, PortalTone> = { praise: "success", flag: "warning", note: "purple" };
const KIND_TILE: Record<string, LucideIcon> = { praise: Star, flag: Flag, note: StickyNote };
export const KindIcon = ({ kind, size = 12 }: { kind: string; size?: number }) =>
  kind === "praise" ? <Star size={size} /> : kind === "flag" ? <Flag size={size} /> : <StickyNote size={size} />;

export function BehaviourView({ classId: wantClass, studentId: wantStudent }: { classId?: string; studentId?: string }) {
  const b = useBehaviour();
  const toast = useToast();
  const [picked, setPicked] = useState(wantClass ?? "");
  const [studentId, setStudentId] = useState(wantStudent ?? "");
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [newest, setNewest] = useState(true);
  const [del, setDel] = useState<BehaviourLog | null>(null);
  const [busy, setBusy] = useState("");
  const now = useMemo(() => new Date(), []);

  if (!b.data.teaching) return <EmptyBlock icon={ShieldCheck} title="Only teachers keep behaviour logs" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!b.ready) return <LoadingSkeleton variant="table" label="Loading behaviour logs…" />;
  if (!b.data.classIds.length) return <EmptyBlock icon={Users} title="No classes yet" hint="Your classes appear here once the school assigns you to one." />;

  const classId = b.data.classIds.includes(picked) ? picked : b.homeClass;
  const student = studentId ? b.studentOf(studentId) : undefined;
  const scoped = timeline(b.rows, { classId, studentId: student ? studentId : undefined }, b.studentOf);
  const pulse = conductPulse(scoped, now);
  const shown = timeline(scoped, { tab, q, newest }, b.studentOf);
  const roster = b.rosterOf(classId);
  const newHref = `/me/behaviour/new?classId=${encodeURIComponent(classId)}${student ? `&studentId=${encodeURIComponent(student.id)}` : ""}`;

  async function share(l: BehaviourLog, notify: boolean) {
    setBusy(l.id);
    try {
      await b.logs.update(l.id, { status: statusFor(notify, l.dossier), notify });
      toast(notify ? "Sent to the parent app" : "Removed from the parent app");
    } catch { toast("Could not update the record. Try again.", "error"); }
    finally { setBusy(""); }
  }
  async function remove() {
    if (!del) return;
    setBusy(del.id);
    try { await b.logs.remove(del.id); toast("Log deleted"); setDel(null); }
    catch { toast("Could not delete the record. Try again.", "error"); }
    finally { setBusy(""); }
  }

  return <div className="space-y-6">
    <PortalHeader title="Behaviour log" icon={ShieldCheck} eyebrow="Students & parents"
      subtitle={`Class ${classIdLabel(classId)} · ${roster.length} students${student ? ` · ${student.name}` : ""}`}
      actions={<Link href={newHref} className={primaryLink}><Plus size={16} />New log</Link>} />

    {(b.data.classIds.length > 1 || student) && <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {b.data.classIds.length > 1 && <div role="group" aria-label="Class" className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {b.data.classIds.map((id) => <button key={id} type="button" aria-pressed={classId === id} className={chip(classId === id)}
          onClick={() => { setPicked(id); setStudentId(""); }}>Class {classIdLabel(id)}</button>)}
      </div>}
      {student && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-on-surface-variant">Showing</span>
        <span className="inline-flex items-center gap-2 rounded-full bg-info-container py-1 pr-1 pl-1 font-semibold text-secondary ring-1 ring-secondary/15">
          <Avatar name={student.name} size={24} />
          {student.name}
          <button type="button" aria-label="Show the whole class" onClick={() => setStudentId("")} className="grid size-6 cursor-pointer place-items-center rounded-full hover:bg-secondary/10"><X size={14} /></button>
        </span>
      </div>}
    </div>}

    <Hero role="region" aria-label="Weekly conduct pulse">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-white/70">This week</p>
          <p className="mt-0.5 text-lg font-bold">Weekly conduct pulse</p>
          <p className="truncate text-xs text-white/80">{pulse.all} {pulse.all === 1 ? "record" : "records"} · {pulse.merits} merits awarded</p>
        </div>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20"><ShieldCheck size={24} /></span>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2.5">
        {([["Praise this week", pulse.praiseWeek, <Star key="s" size={14} />], ["Flags this week", pulse.flagsWeek, <Flag key="f" size={14} />], ["Positive", `${pulse.sentiment}%`, <Smile key="p" size={14} />]] as const).map(([label, v, icon]) =>
          <div key={label} className="min-w-0 rounded-lg bg-white/12 px-3 py-2.5 ring-1 ring-white/15 backdrop-blur-sm">
            <dd className="flex items-center gap-1.5 text-xl font-bold tabular-nums">{v}<span className="text-white/70">{icon}</span></dd>
            <dt className="truncate text-[11px] font-medium text-white/75">{label}</dt>
          </div>)}
      </dl>
    </Hero>

    <Surface className="space-y-3 p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchBox value={q} onChange={setQ} placeholder="Search student, roll no., badge or note" className="sm:flex-1" />
        <Button variant="outline" className="!rounded-full" onClick={() => setNewest(!newest)} aria-label={newest ? "Newest first" : "Oldest first"}><ArrowDownUp size={16} />{newest ? "Newest first" : "Oldest first"}</Button>
      </div>
      <PortalTabs label="Record type" items={[
        { id: "all", label: "All records", count: pulse.all }, { id: "praise", label: "Praise", count: pulse.praise },
        { id: "flag", label: "Guidance flags", count: pulse.flags }, { id: "note", label: "Pastoral notes", count: pulse.notes },
      ]} value={tab} onChange={(t) => setTab(t as Tab)} />
    </Surface>

    {!shown.length ? <EmptyBlock icon={q ? Search : ShieldCheck} title={q ? "No matching records" : "No conduct records"} hint={q ? "Try another search." : "Use New log to record praise, a guidance flag or a note."} />
      : <ul className="grid gap-3 lg:grid-cols-2" aria-label="Conduct timeline">{shown.map((l) => <li key={l.id} className="min-w-0">
        <LogCard l={l} student={b.studentOf(l.studentId)} now={now} busy={busy === l.id} onShare={(v) => void share(l, v)} onDelete={() => setDel(l)} />
      </li>)}</ul>}

    <Modal open={!!del} onClose={() => setDel(null)} title="Delete log?" subtitle={del?.notify ? "This conduct record will be removed, also from the parent app." : "This conduct record will be removed."}
      footer={<><Button variant="outline" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" disabled={!!busy} onClick={() => void remove()}>Delete</Button></>}>
      {del && <p className="text-sm">{del.badge} · {b.studentOf(del.studentId)?.name ?? "Unknown student"}</p>}
    </Modal>
  </div>;
}

function LogCard({ l, student, now, busy, onShare, onDelete }: { l: BehaviourLog; student?: Student; now: Date; busy: boolean; onShare: (notify: boolean) => void; onDelete: () => void }) {
  const name = student?.name ?? "Unknown student";
  return <article aria-label={`${KIND_LABEL[l.kind] ?? "Record"} for ${name}`} className="flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card">
    <div className="flex items-start gap-3">
      <IconTile icon={KIND_TILE[l.kind] ?? StickyNote} tone={KIND_PTONE[l.kind] ?? "neutral"} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate">
          {student ? <Link href={`/me/classes/${encodeURIComponent(studentClassId(student))}/students/${encodeURIComponent(student.id)}`} className="font-semibold text-on-surface hover:text-secondary">{name}</Link>
            : <span className="font-semibold">{name}</span>}
          {student && <span className="ml-2 text-xs text-on-surface-variant">{rollTag(student.roll)}</span>}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge tone={KIND_TONE[l.kind] ?? "neutral"}><KindIcon kind={l.kind} />{l.badge || KIND_LABEL[l.kind]}</Badge>
          {l.kind === "praise" && Number(l.merits) > 0 && <Badge tone="success">+{l.merits} merits</Badge>}
          {l.nominated && <Badge tone="info">Star nominee</Badge>}
        </div>
      </div>
    </div>
    {(l.context || l.note) && <div className="mt-3 rounded-md bg-surface-container-low px-3.5 py-3">
      {l.context && <p className="text-xs font-bold uppercase tracking-wide text-secondary">{l.context}</p>}
      {l.note && <p className={cn("text-sm whitespace-pre-line text-on-surface", l.context && "mt-1")}>{l.note}</p>}
    </div>}
    {l.attachment && (l.attachmentUrl
      ? <a href={l.attachmentUrl} target="_blank" rel="noreferrer" className="mt-2.5 inline-flex max-w-full items-center gap-1.5 self-start rounded-full bg-info-container px-3 py-1 text-xs font-semibold text-secondary hover:underline"><Paperclip size={13} /><span className="truncate">{l.attachment}</span></a>
      : <p className="mt-2.5 inline-flex max-w-full items-center gap-1.5 self-start rounded-full bg-surface-container px-3 py-1 text-xs text-on-surface-variant"><Paperclip size={13} /><span className="truncate">{l.attachment}</span></p>)}
    <div aria-hidden className="min-h-3 flex-1" />
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-outline-variant/60 pt-3 text-xs text-on-surface-variant">
      <span className="min-w-0 flex-1 truncate">{[l.teacher, agoLabel(l.at, now)].filter(Boolean).join(" • ")}</span>
      <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold", l.notify ? "bg-info-container text-secondary" : "bg-surface-container")}>{l.notify ? <MailCheck size={13} /> : <EyeOff size={13} />}{shareLabel(l)}</span>
      <div className="flex gap-1">
        {l.notify
          ? <Button size="sm" variant="ghost" className="!rounded-full" disabled={busy} onClick={() => onShare(false)} aria-label={`Remove from the parent app for ${name}`}><EyeOff size={14} />Unshare</Button>
          : <Button size="sm" variant="ghost" className="!rounded-full text-secondary" disabled={busy} onClick={() => onShare(true)} aria-label={`Notify parent for ${name}`}><Send size={14} />Notify parent</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete} aria-label={`Delete log for ${name}`} className="!rounded-full text-error"><Trash2 size={14} /></Button>
      </div>
    </div>
  </article>;
}
