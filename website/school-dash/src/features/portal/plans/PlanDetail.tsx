"use client";
// /me/plans/{id} (lesson_plan_detail_screen.dart): what the plan covers, the reviewer's note, the sessions on a timeline
// (mark taught with a note, skip, reopen), attachments; send for review, edit, copy to another section and delete.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookOpenText, CalendarRange, Copy, ExternalLink, FileText, Image as ImageIcon, MessageSquareWarning, NotebookPen, Paperclip, Pencil, RotateCcw, Send, ShieldCheck, SkipForward, StickyNote, Target, Trash2, Users, type LucideIcon } from "lucide-react";
import { Button, EmptyState, LoadingSkeleton, Modal, useToast } from "@/components/ui";
import { Hero, HeroStat, IconTile, Panel, PortalHeader, Surface, TONE } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { classIdLabel, classRoster } from "../teaching";
import { todayIso } from "../shared";
import { usePlans } from "./usePlans";
import { PlanBadge, SessionDot, TaughtDialog } from "./parts";
import {
  canSubmit, copiedPlan, isCompleted, markMessage, markSession, newPlanBody, newPlanId, periodPassed, planCode, plannedCount, planWrite, progressOf, sentForReview,
  sessionDay, slotLabel, slotsFor, suggestSessionDates, taughtCount, type BellSlot, type Plan, type Session, type SessionStatus,
} from "./logic";

export function PlanDetail({ id }: { id: string }) {
  const toast = useToast();
  const router = useRouter();
  const { data, store, plans, bells, ready } = usePlans();
  const [marking, setMarking] = useState<Session | null>(null);
  const [copying, setCopying] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!data.teaching) return <EmptyState title="Only teachers have lesson plans" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!ready) return <LoadingSkeleton variant="details" label="Loading the lesson plan…" />;
  const p = plans.find((x) => x.id === id);
  if (!p) return <Surface><EmptyState title="Lesson plan not found" hint="It may have been deleted." action={<Link href="/me/plans" className="text-sm font-semibold text-secondary">Back to lesson plans</Link>} /></Surface>;
  const plan = p;
  const today = todayIso();

  async function save(next: Plan, ok: string) {
    setBusy(true);
    try { await store.update(next.id, planWrite(next, data.staffId)); toast(ok); return true; }
    catch { toast("Could not save. Check your connection.", "error"); return false; }
    finally { setBusy(false); }
  }
  const mark = (s: Session, status: SessionStatus, note?: string) => { const next = markSession(plan, s.id, status, note); return save(next, markMessage(next, status)); };
  async function remove() {
    if (!window.confirm(`Delete lesson plan? "${plan.title}" and its sessions will be removed.`)) return;
    try { await store.remove(plan.id); toast("Lesson plan deleted"); router.push("/me/plans"); } catch { toast("Could not delete the plan", "error"); }
  }
  const targets = data.classIds.filter((c) => c !== plan.classId && classIdLabel(c) !== plan.cls && data.subjectsFor(c).includes(plan.subject));
  async function copyTo(classId: string) {
    const cls = classIdLabel(classId);
    const now = new Date();
    const dates = suggestSessionDates({ periods: slotsFor(data.periods, classId, plan.subject), from: today, count: plan.sessions.length, skip: (d, s) => periodPassed(d, s, bells, now) });
    const copy = copiedPlan(plan, { cls, classId }, dates);
    copy.code = planCode(plans, copy);
    setBusy(true);
    try { await store.create({ id: newPlanId(), ...newPlanBody(copy, data.staffId) }); toast(`Copied to ${cls} as a draft`); setCopying(false); }
    catch { toast("Could not copy the plan", "error"); }
    finally { setBusy(false); }
  }

  const submit = canSubmit(plan);
  const sendLabel = plan.review.state === "changes" ? "Send again" : "Send for review";
  return <div className="mx-auto max-w-4xl space-y-5">
    <PortalHeader title="Lesson plan" subtitle={plan.code || undefined} icon={NotebookPen} back={{ href: "/me/plans", label: "Back to lesson plans" }}
      actions={<>
        <Link href={`/me/plans/${plan.id}/edit`} className={cn("inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition",
          submit ? "border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low" : "bg-secondary text-on-secondary shadow-card hover:bg-secondary-container")}><Pencil size={15} />Edit</Link>
        {submit && <Button disabled={busy} onClick={() => save(sentForReview(plan), "Sent for review")}><Send size={15} />{sendLabel}</Button>}
        <Button variant="outline" onClick={() => targets.length ? setCopying(true) : toast(`You teach ${plan.subject} in no other section.`)}><Copy size={15} />Copy</Button>
        <Button variant="ghost" className="text-error" onClick={remove}><Trash2 size={15} />Delete</Button>
      </>} />

    <Header p={plan} />
    {plan.review.state === "changes" && plan.review.note && <Banner tone="danger" icon={MessageSquareWarning} title={`Changes asked${plan.review.by ? ` by ${plan.review.by}` : ""}`} text={plan.review.note} />}
    {plan.review.state === "approved" && plan.review.note && <Banner tone="success" icon={ShieldCheck} title="Approved" text={plan.review.note} />}

    {plan.outcomes.length > 0 && <Panel title="Learning outcomes" icon={Target} tone="purple" subtitle={`${plan.outcomes.length} outcome${plan.outcomes.length === 1 ? "" : "s"}`}>
      <ol className="space-y-2">{plan.outcomes.map((o, i) => <li key={i} className="flex gap-3 rounded-md bg-surface-container-low px-3 py-2.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-info-container text-[11px] font-extrabold text-secondary">{i + 1}</span>
        <p className="text-sm leading-relaxed text-on-surface">{o}</p>
      </li>)}</ol>
    </Panel>}

    <Panel title={`Sessions (${plan.sessions.length})`} aria-label="Sessions" icon={CalendarRange} subtitle={`${taughtCount(plan)} taught • ${plan.sessions.filter((x) => x.status === "planned").length} to go`}>
      {!plan.sessions.length ? <p className="rounded-md bg-surface-container-low p-4 text-sm text-on-surface-variant">No sessions yet. Edit the plan to add them.</p>
        : <ol className="space-y-0">{plan.sessions.map((s, i) => <SessionItem key={s.id || i} plan={plan} s={s} n={i + 1} last={i === plan.sessions.length - 1} today={today} bells={bells} busy={busy}
          onTaught={() => setMarking(s)} onMark={(st) => mark(s, st)} />)}</ol>}
    </Panel>

    {plan.attachments.length > 0 && <Panel title={`Attachments (${plan.attachments.length})`} aria-label="Attachments" icon={Paperclip} tone="success">
      <ul className="-mx-2 space-y-0.5">{plan.attachments.map((a, i) => {
        const image = a.kind === "image" || (a.contentType ?? "").startsWith("image/");
        const link = a.url?.startsWith("http");
        const body = <><IconTile icon={image ? ImageIcon : FileText} tone={image ? "purple" : "danger"} size={36} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.name}</span>{a.size && <span className="block text-xs text-on-surface-variant">{a.size}</span>}</span>{link && <ExternalLink size={15} className="shrink-0 text-outline" />}</>;
        return <li key={i}>{link
          ? <a href={a.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-surface-container-low">{body}</a>
          : <div className="flex items-center gap-3 rounded-md px-2 py-2">{body}</div>}</li>;
      })}</ul>
    </Panel>}

    <TaughtDialog session={marking} onClose={() => setMarking(null)} onSave={async (note) => { if (marking && await mark(marking, "taught", note)) setMarking(null); }} />
    <Modal open={copying} onClose={() => setCopying(false)} title="Copy to another section" subtitle="Sessions get dates from that class's timetable; the copy starts as a draft.">
      <ul className="space-y-2">{targets.map((c) => <li key={c}>
        <button type="button" disabled={busy} onClick={() => copyTo(c)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-outline-variant/80 px-3 py-2.5 text-left transition hover:border-secondary/30 hover:bg-surface-container-low disabled:opacity-50">
          <IconTile icon={Users} size={36} />
          <span className="min-w-0 flex-1"><span className="block font-semibold">Class {classIdLabel(c)}</span><span className="text-xs text-on-surface-variant">{classRoster(data.students, c).length} students</span></span>
        </button>
      </li>)}</ul>
    </Modal>
  </div>;
}

function Header({ p }: { p: Plan }) {
  const pct = Math.round(progressOf(p) * 100);
  const skipped = p.sessions.filter((x) => x.status === "skipped").length;
  return <Hero role="region" aria-label="Plan">
    <div className="flex items-center gap-2">
      <p className="inline-flex min-w-0 items-center gap-1.5 truncate rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/90 ring-1 ring-white/20"><BookOpenText size={12} className="shrink-0" /><span className="truncate">{[p.cls, p.subject, p.chapter].filter(Boolean).join(" • ")}</span></p>
      <span className="ml-auto shrink-0 [&>span]:ring-1 [&>span]:ring-white/30"><PlanBadge p={p} /></span>
    </div>
    <h2 className="mt-3 text-[26px] leading-8 font-extrabold tracking-tight break-words">{p.title}</h2>
    {p.summary && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/80">{p.summary}</p>}
    <div className="mt-5 rounded-lg bg-white/12 p-3 ring-1 ring-white/15">
      <div className="h-2 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Sessions taught" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-sm font-semibold">{isCompleted(p) ? "All sessions taught" : `${taughtCount(p)} of ${plannedCount(p)} sessions taught`}</p>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2.5">
      <HeroStat label="Sessions" value={p.sessions.length} />
      <HeroStat label="Progress" value={`${pct}%`} />
      <HeroStat label="Skipped" value={skipped} warn={skipped > 0} />
    </div>
  </Hero>;
}

function Banner({ tone, icon, title, text }: { tone: "danger" | "success"; icon: LucideIcon; title: string; text: string }) {
  return <div role="note" aria-label={title} className={cn("flex gap-3 rounded-lg border p-4", TONE[tone].bg, tone === "danger" ? "border-error/15" : "border-success/15")}>
    <IconTile icon={icon} tone={tone} size={36} className="bg-white/70" />
    <div className="min-w-0"><p className={cn("text-sm font-bold", TONE[tone].fg)}>{title}</p><p className="mt-0.5 text-sm whitespace-pre-line text-on-surface">{text}</p></div>
  </div>;
}

function SessionItem({ plan, s, n, last, today, bells, busy, onTaught, onMark }: {
  plan: Plan; s: Session; n: number; last: boolean; today: string; bells: BellSlot[]; busy: boolean; onTaught: () => void; onMark: (st: SessionStatus) => void;
}) {
  const when = [sessionDay(s.date, today), slotLabel(s.slot, bells)].filter(Boolean).join(" • ");
  const open = s.status === "planned";
  const label = s.focus || `Session ${n}`;
  return <li aria-label={`Session ${n}`} className="flex gap-3">
    <div className="flex w-7 flex-col items-center"><SessionDot s={s} n={n} today={today} />{!last && <span className="my-1 w-0.5 flex-1 bg-outline-variant" />}</div>
    <div className={cn("mb-3 min-w-0 flex-1 rounded-lg border p-3.5 transition-colors", last && "mb-0",
      s.date === today && open ? "border-secondary/30 bg-info-container/50" : s.status === "taught" ? "border-success/15 bg-success-container/30" : "border-outline-variant/80 bg-surface-container-lowest")}>
      <p className={cn("t-caption truncate tracking-wide uppercase", s.date === today && open ? "font-bold text-secondary" : "text-on-surface-variant")}>Session {n} • {when}</p>
      <p className={cn("mt-0.5 font-semibold", s.status === "skipped" ? "text-on-surface-variant line-through" : "text-on-surface")}>{label}</p>
      {s.activities.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{s.activities.map((a, j) => <span key={j} className="rounded-full bg-surface-container px-2.5 py-0.5 text-xs font-medium text-on-surface">{a.mins}′ {a.title}</span>)}</div>}
      {s.homework && <p className="mt-2 rounded-md bg-warning-container/50 px-2.5 py-1.5 text-xs"><span className="font-semibold text-warning">Homework</span> <span className="text-on-surface">{s.homework}</span></p>}
      {s.note && <p className="mt-2 flex gap-1.5 text-xs text-on-surface-variant italic"><StickyNote size={13} className="mt-px shrink-0 not-italic" />{s.note}</p>}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {open && !plan.draft && <Button size="sm" variant={s.date === today ? "primary" : "outline"} disabled={busy} onClick={onTaught} aria-label={`Mark session ${n} as taught`}><NotebookPen size={14} />Mark as taught</Button>}
        {!open && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark("planned")} aria-label={`Mark session ${n} as not taught`}><RotateCcw size={14} />Mark as not taught</Button>}
        {s.status !== "skipped" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark("skipped")} aria-label={`Skip session ${n}`}><SkipForward size={14} />Skip</Button>}
      </div>
    </div>
  </li>;
}
