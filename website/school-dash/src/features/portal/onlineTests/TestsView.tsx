"use client";
// /me/tests: the teacher's online tests (online_tests_screen.dart): search, status tabs with counts and a card per
// test with its actions (preview, edit, start, end & publish results, reuse, delete). A card opens the test.
import Link from "next/link";
import { useState } from "react";
import { CalendarDays, ClipboardList, Copy, Eye, FileQuestion, Hash, PenLine, Play, Plus, Radio, Square, Trash2, Users } from "lucide-react";
import { Badge, EmptyState, LoadingSkeleton, SearchBox, useToast } from "@/components/ui";
import { IconTile, PortalHeader, PortalTabs, StatTile, Surface, TONE as PTONE } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { todayIso } from "../shared";
import { useOnlineTests } from "./useOnlineTests";
import { TABS, actionsOf, filterTests, paperLine, statusPill, tabCounts, type OnlineTest, type Tab } from "./logic";

export const NOT_TEACHING = <EmptyState title="Only teachers have online tests" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;

export function TestsView() {
  const { data, tests, ready, actions } = useOnlineTests();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");

  if (!data.teaching) return NOT_TEACHING;
  if (!ready) return <LoadingSkeleton variant="table" label="Loading online tests…" />;

  const today = todayIso();
  const counts = tabCounts(tests);
  const shown = filterTests(tests, tab, q);

  async function run(t: OnlineTest, kind: "start" | "end" | "reuse" | "remove") {
    if (kind === "end" && !window.confirm(`End "${t.title}"? Students will no longer be able to submit.`)) return;
    if (kind === "remove" && !window.confirm(`Delete "${t.title}"? This removes the test and its results.`)) return;
    setBusy(t.id);
    try {
      await actions[kind](t);
      toast({ start: "Test is now live", end: "Test ended. Results summary ready", reuse: "Copied as a draft", remove: "Test deleted" }[kind]);
    } catch {
      toast("Could not update the test. Check your connection.", "error");
    } finally {
      setBusy("");
    }
  }

  return <div className="space-y-6">
    <PortalHeader title="Online tests" subtitle={`${counts.upcoming} upcoming • ${counts.live} live`} icon={FileQuestion} eyebrow="Teaching"
      actions={<Link href="/me/tests/new" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-secondary px-4 text-sm font-semibold text-on-secondary shadow-card transition hover:bg-secondary-container sm:w-auto"><Plus size={16} />Create test</Link>} />

    <section aria-label="Overview" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatTile label="Live" value={counts.live} icon={Radio} tone={counts.live ? "danger" : "neutral"} />
      <StatTile label="Upcoming" value={counts.upcoming} icon={CalendarDays} tone="brand" />
      <StatTile label="Drafts" value={counts.draft} icon={PenLine} tone="warning" />
      <StatTile label="Completed" value={counts.completed} icon={ClipboardList} tone="success" />
    </section>

    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <PortalTabs label="Test status" items={TABS.map(([id, label]) => ({ id, label, count: counts[id] }))} value={tab} onChange={setTab} />
      <SearchBox value={q} onChange={setQ} placeholder="Search tests, subjects, classes…" className="w-full lg:max-w-xs" />
    </div>

    {!shown.length ? <Surface><EmptyState title="No tests found" hint={tests.length ? "Try another search or tab." : "Create a test to get started."} /></Surface>
      : <div className="grid gap-4 lg:grid-cols-2">{shown.map((t) => <TestCard key={t.id} t={t} today={today} busy={busy === t.id} onAction={(k) => run(t, k)} />)}</div>}
  </div>;
}

const action = "inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-outline-variant/80 bg-surface-container-lowest px-3 text-sm font-semibold text-secondary transition-colors hover:border-secondary/40 hover:bg-info-container disabled:opacity-50";

function TestCard({ t, today, busy, onAction }: { t: OnlineTest; today: string; busy: boolean; onAction: (k: "start" | "end" | "reuse" | "remove") => void }) {
  const pill = statusPill(t, today);
  const can = actionsOf(t.status);
  const r = t.results;
  return <article aria-label={`Test ${t.title}`} className="flex flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card transition hover:border-secondary/30 sm:p-5">
    <div className="flex items-start gap-3">
      <IconTile icon={t.status === "live" ? Radio : t.status === "completed" ? ClipboardList : t.status === "draft" ? PenLine : CalendarDays} tone={pill.tone} size={42} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn("inline-flex min-w-0 items-center gap-1.5 truncate rounded-full px-2.5 py-0.5 text-xs font-semibold", PTONE[pill.tone].bg, PTONE[pill.tone].fg)}>
            {t.status === "live" && <span className="size-1.5 animate-pulse rounded-full bg-current" />}{pill.label}
          </span>
          <span className="truncate text-xs text-on-surface-variant">Class {t.cls} • {t.subject}</span>
        </div>
        <Link href={`/me/tests/${t.id}`} className="mt-1.5 line-clamp-2 text-base leading-snug font-bold text-on-surface hover:text-secondary">{t.title}</Link>
        <p className="mt-0.5 text-sm text-on-surface-variant">{paperLine(t)}</p>
      </div>
    </div>
    <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant"><Users size={14} className="text-outline" />Class {t.cls} ({t.students} students enrolled){t.code ? <Badge className="ml-auto"><Hash size={11} />{t.code}</Badge> : null}</p>
    {r && <dl aria-label="Results" className="mt-3 grid grid-cols-4 gap-1 rounded-md bg-surface-container-low p-2.5 text-center">
      {([["Submitted", `${r.submitted}/${t.students}`], ["Average", `${r.avg}%`], ["Highest", r.high], ["Lowest", r.low]] as const).map(([l, v]) =>
        <div key={l} className="min-w-0"><dd className="font-bold text-on-surface tabular-nums">{v}</dd><dt className="truncate text-[11px] text-on-surface-variant">{l}</dt></div>)}
    </dl>}
    <div className="mt-auto flex flex-wrap gap-2 pt-4">
      <Link href={`/me/tests/${t.id}`} className={action}><Eye size={16} />{r ? "Results" : "Preview"}</Link>
      {can.edit && <Link href={`/me/tests/${t.id}/edit`} className={action}><PenLine size={16} />Edit</Link>}
      {can.reuse && <button type="button" disabled={busy} onClick={() => onAction("reuse")} className={action}><Copy size={16} />Reuse</button>}
      {can.start && <button type="button" disabled={busy} onClick={() => onAction("start")} className={cn(action, "!border-secondary !bg-secondary !text-on-secondary hover:!bg-secondary-container")}><Play size={16} />Start now</button>}
      {can.end && <button type="button" disabled={busy} onClick={() => onAction("end")} className={cn(action, "basis-full !border-error/20 !bg-error-container !text-on-error-container")}><Square size={14} />End test & publish results</button>}
      {can.remove && <button type="button" disabled={busy} aria-label={`Delete ${t.title}`} onClick={() => onAction("remove")} className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[10px] text-error transition-colors hover:bg-error-container disabled:opacity-50"><Trash2 size={16} /></button>}
    </div>
  </article>;
}
