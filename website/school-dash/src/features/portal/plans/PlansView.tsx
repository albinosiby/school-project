"use client";
// /me/plans (lesson_plans_screen.dart): today's sessions first (one tap marks one taught), then the teacher's plans — a
// chapter taught over sessions — by state: Active, Drafts, In review, Completed.
import Link from "next/link";
import { useState } from "react";
import { BookOpen, CalendarDays, CheckCheck, Check, CheckCircle2, ChevronRight, Hourglass, NotebookPen, Plus, Search } from "lucide-react";
import { Button, EmptyState, LoadingSkeleton, SearchBox, useToast } from "@/components/ui";
import { IconTile, Panel, PortalHeader, StatTile, Surface, type PortalTone } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { todayIso } from "../shared";
import { usePlans } from "./usePlans";
import { PlanBadge, PlanProgress, PlansNav, SessionDot, TaughtDialog } from "./parts";
import {
  TABS, inTab, isActive, isCompleted, markMessage, markSession, matchesQuery, nextSession, planWrite, taughtCount, sessionDay, slotLabel, tabPlans, todaySessions,
  type BellSlot, type Plan, type Session, type Tab,
} from "./logic";

const NEW_LINK = "inline-flex h-10 items-center gap-2 rounded-lg bg-secondary px-4 text-sm font-semibold text-on-secondary shadow-card transition hover:bg-secondary-container";

export function PlansView() {
  const toast = useToast();
  const { data, store, plans, bells, ready } = usePlans();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Tab>("active");
  const [marking, setMarking] = useState<{ plan: Plan; session: Session } | null>(null);

  if (!data.teaching) return <EmptyState title="Only teachers have lesson plans" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!ready) return <LoadingSkeleton variant="table" label="Loading lesson plans…" />;

  const today = todayIso();
  const found = plans.filter((p) => matchesQuery(p, q));
  const shown = tabPlans(found, tab, today);
  const todays = todaySessions(plans, today);
  const active = plans.filter(isActive).length, drafts = plans.filter((p) => p.draft).length;
  const inReview = plans.filter((p) => inTab(p, "review")).length;
  const taughtTotal = plans.reduce((n, p) => n + taughtCount(p), 0);
  const leftToday = todays.filter(({ session }) => session.status !== "taught").length;

  async function taught(note: string) {
    if (!marking) return;
    const next = markSession(marking.plan, marking.session.id, "taught", note);
    try { await store.update(next.id, planWrite(next, data.staffId)); toast(markMessage(next, "taught")); setMarking(null); }
    catch { toast("Could not save. Check your connection.", "error"); }
  }

  return <div className="space-y-6">
    <PortalHeader title="Lesson plans" subtitle={`${active} active • ${drafts} draft`} icon={NotebookPen} eyebrow="Teaching"
      actions={<Link href="/me/plans/new" className={NEW_LINK}><Plus size={16} />New plan</Link>} />
    <PlansNav on="plans" />

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="Active plans" value={active} icon={BookOpen} />
      <StatTile label="Lessons today" value={todays.length} icon={CalendarDays} tone={leftToday ? "warning" : "success"} sub={todays.length ? (leftToday ? `${leftToday} to mark` : "All taught") : "Nothing planned"} />
      <StatTile label="Sessions taught" value={taughtTotal} icon={CheckCheck} tone="success" />
      <StatTile label="Awaiting review" value={inReview} icon={Hourglass} tone={inReview ? "purple" : "neutral"} />
    </div>

    {todays.length > 0 && <Panel title="Today's lessons" icon={CalendarDays} tone="brand" subtitle={`${todays.length} session${todays.length === 1 ? "" : "s"} planned for today`}>
      <div className="space-y-2.5">
        {todays.map(({ plan, session }) => <TodayCard key={`${plan.id}_${session.id}`} plan={plan} session={session} today={today} bells={bells} onTaught={() => setMarking({ plan, session })} />)}
      </div>
    </Panel>}

    <Surface className="space-y-3 p-3 sm:p-4">
      <SearchBox value={q} onChange={setQ} placeholder="Search chapters, classes or subjects…" />
      <div role="group" aria-label="Plan status" className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map(([id, label]) => {
          const on = id === tab;
          return <button key={id} type="button" aria-pressed={on} onClick={() => setTab(id)}
            className={cn("inline-flex shrink-0 cursor-pointer items-center rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
              on ? "border-secondary bg-secondary text-on-secondary shadow-sm" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-secondary/40 hover:text-on-surface")}>
            {label} <span className={cn("ml-1.5 rounded-full px-1.5 text-[11px] tabular-nums", on ? "bg-white/20" : "bg-surface-container")}>{found.filter((p) => inTab(p, id)).length}</span>
          </button>;
        })}
      </div>
    </Surface>

    {!shown.length ? <Surface><div className="grid place-items-center pt-6"><IconTile icon={plans.length ? Search : NotebookPen} tone="neutral" size={48} /></div><EmptyState title={plans.length ? "Nothing here" : "No lesson plans yet"}
      hint={plans.length ? "Try another tab or search." : "Plan a chapter as a set of sessions — dates come from your timetable."}
      action={plans.length ? undefined : <Link href="/me/plans/new" className={NEW_LINK}><Plus size={16} />New plan</Link>} /></Surface>
      : <div className="grid gap-4 lg:grid-cols-2">{shown.map((p) => <PlanCard key={p.id} p={p} today={today} bells={bells} />)}</div>}

    <TaughtDialog session={marking?.session ?? null} onClose={() => setMarking(null)} onSave={taught} />
  </div>;
}

function TodayCard({ plan, session, today, bells, onTaught }: { plan: Plan; session: Session; today: string; bells: BellSlot[]; onTaught: () => void }) {
  const n = plan.sessions.findIndex((s) => s.id === session.id) + 1;
  const done = session.status === "taught";
  return <div className={cn("flex items-center gap-3 rounded-lg border px-3.5 py-3 transition-colors", done ? "border-success/20 bg-success-container/50" : "border-secondary/15 bg-info-container/60")}>
    <SessionDot s={session} n={n} today={today} />
    <Link href={`/me/plans/${plan.id}`} className="min-w-0 flex-1">
      <p className="truncate text-xs font-bold text-secondary">{[slotLabel(session.slot, bells), `${plan.cls} ${plan.subject}`].filter(Boolean).join(" • ")}</p>
      <p className="line-clamp-2 font-semibold text-on-surface">{session.focus || plan.title}</p>
      <p className="truncate text-xs text-on-surface-variant">{plan.title} • Session {n} of {plan.sessions.length}</p>
    </Link>
    {done ? <CheckCircle2 size={24} className="shrink-0 text-success" aria-label="Taught" />
      : <Button size="sm" className="shrink-0 rounded-full" onClick={onTaught} aria-label={`Taught: ${session.focus || plan.title}`}><Check size={14} />Taught</Button>}
  </div>;
}

function PlanCard({ p, today, bells }: { p: Plan; today: string; bells: BellSlot[] }) {
  const next = nextSession(p, today);
  const tone: PortalTone = p.draft ? "neutral" : isCompleted(p) ? "success" : p.review.state === "changes" ? "danger" : p.review.state === "submitted" ? "warning" : "brand";
  return <Link href={`/me/plans/${p.id}`} aria-label={`Plan ${p.title}`}
    className="group flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card transition hover:-translate-y-0.5 hover:border-secondary/30 hover:shadow-[0_12px_28px_-14px_rgb(15_23_42/0.22)] sm:p-5">
    <div className="flex items-start gap-3">
      <IconTile icon={BookOpen} tone={tone} size={42} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs font-semibold text-on-surface-variant">{[p.cls, p.subject, p.chapter].filter(Boolean).join(" • ")}</p>
          <PlanBadge p={p} />
        </div>
        <p className="mt-0.5 line-clamp-2 text-base font-bold text-on-surface">{p.title}</p>
      </div>
      <ChevronRight size={18} className="mt-1 shrink-0 text-outline transition-transform group-hover:translate-x-0.5 group-hover:text-secondary" />
    </div>
    <div className="mt-4"><PlanProgress p={p} /></div>
    {next && !isCompleted(p) && <p className="mt-3 flex items-center gap-1.5 truncate rounded-md bg-surface-container-low px-2.5 py-2 text-xs text-on-surface-variant">
      <CalendarDays size={14} className="shrink-0 text-secondary" />
      <span className="font-bold text-on-surface">Next: {sessionDay(next.date, today)}{next.slot ? ` • ${slotLabel(next.slot, bells)}` : ""}</span>
      {next.focus && <span className="truncate">{next.focus}</span>}
    </p>}
    {p.code && <p className="mt-auto flex items-center gap-1 pt-2.5 text-[11px] font-medium text-outline">{p.code}</p>}
  </Link>;
}
