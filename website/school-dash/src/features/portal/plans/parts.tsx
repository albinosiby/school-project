"use client";
// Small pieces shared by the lesson plan views (lesson_plan_widgets.dart): the review / draft badge, the progress bar,
// the session dot, the "Mark as taught" note dialog and the Plans / Progress log switch.
import Link from "next/link";
import { useState } from "react";
import { BarChart3, BookOpen, Check, CheckCircle2, Hourglass, Minus, PencilLine, ShieldCheck } from "lucide-react";
import { Badge, Button, Field, Modal, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { REVIEW_LABEL, isCompleted, plannedCount, progressOf, taughtCount, type Plan, type Session } from "./logic";

/** "Draft", or the review state (nothing for a plan never sent) */
export function PlanBadge({ p }: { p: Plan }) {
  if (p.draft) return <Badge>Draft</Badge>;
  const s = p.review.state;
  if (s === "none") return null;
  const Icon = s === "submitted" ? Hourglass : s === "approved" ? ShieldCheck : PencilLine;
  return <Badge tone={s === "submitted" ? "warning" : s === "approved" ? "success" : "danger"}><Icon size={12} />{REVIEW_LABEL[s]}</Badge>;
}

/** progress bar with "3 of 5 taught" */
export function PlanProgress({ p }: { p: Plan }) {
  const pct = Math.round(progressOf(p) * 100);
  return <div className="flex items-center gap-3">
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-container-high" role="progressbar" aria-label="Sessions taught" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", isCompleted(p) ? "bg-success" : "bg-secondary")} style={{ width: `${pct}%` }} />
    </div>
    <span className="text-xs font-semibold whitespace-nowrap text-on-surface-variant tabular-nums">{plannedCount(p) === 0 ? "No sessions" : `${taughtCount(p)} of ${plannedCount(p)} taught`}</span>
  </div>;
}

/** tick when taught, number when planned (filled for today), dash when skipped */
export function SessionDot({ s, n, today }: { s: Session; n: number; today: string }) {
  const now = s.status === "planned" && s.date === today;
  return <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] text-xs font-bold",
    s.status === "taught" ? "border-success bg-success text-white"
      : s.status === "skipped" ? "border-outline-variant bg-surface-container text-on-surface-variant"
        : now ? "border-secondary bg-secondary text-on-secondary" : "border-secondary/40 bg-surface-container-lowest text-secondary")}>
    {s.status === "taught" ? <Check size={15} /> : s.status === "skipped" ? <Minus size={15} /> : n}
  </span>;
}

/** asks how the session went; the note may be empty */
export function TaughtDialog({ session, onClose, onSave }: { session: Session | null; onClose: () => void; onSave: (note: string) => Promise<void> | void }) {
  return <Modal open={!!session} onClose={onClose} title="Mark as taught" subtitle={session?.focus || undefined}>
    {session && <TaughtForm key={session.id} initial={session.note} onSave={onSave} />}
  </Modal>;
}
function TaughtForm({ initial, onSave }: { initial: string; onSave: (note: string) => Promise<void> | void }) {
  const [note, setNote] = useState(initial);
  const [busy, setBusy] = useState(false);
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSave(note.trim()); } finally { setBusy(false); } }}>
    <Field label="How did it go? (optional)">
      <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Finished examples; carry the word problems to next session" />
    </Field>
    <Button type="submit" className="w-full" disabled={busy}><CheckCircle2 size={16} />Mark as taught</Button>
  </form>;
}

/** Plans | Progress log: the app's segmented switch, as links */
export function PlansNav({ on }: { on: "plans" | "progress" }) {
  const item = (id: "plans" | "progress", href: string, label: string, Icon: typeof BookOpen) =>
    <Link href={href} aria-current={on === id ? "page" : undefined}
      className={cn("inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-sm font-semibold transition-all max-sm:flex-1",
        on === id ? "bg-surface-container-lowest text-secondary shadow-[0_1px_3px_rgb(15_23_42/0.12)]" : "text-on-surface-variant hover:text-on-surface")}><Icon size={15} aria-hidden />{label}</Link>;
  return <nav aria-label="Lesson plan pages" className="flex w-full gap-1 rounded-[14px] border border-outline-variant/80 bg-surface-container p-1 sm:w-fit">
    {item("plans", "/me/plans", "Lesson plans", BookOpen)}{item("progress", "/me/plans/progress", "Progress log", BarChart3)}
  </nav>;
}
