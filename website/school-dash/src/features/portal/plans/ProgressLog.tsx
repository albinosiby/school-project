"use client";
// /me/plans/progress (progress_log_screen.dart): the syllabus progress log — overall completion against the target,
// each division's topics (one click logs a taught period) — and its submission to the vice principal.
// `tk_syllabus` (one doc per division) and `tk_syllabus_meta_{staffId}` are teacher-private (SyllabusRepository).
import { useMemo, useState } from "react";
import { AlertTriangle, BarChart3, CalendarDays, CheckCircle2, FlaskConical, Hourglass, Info, Layers, PencilLine, Send, ShieldCheck, Timer, TrendingDown, TrendingUp, Undo2 } from "lucide-react";
import { Badge, Button, EmptyState, LoadingSkeleton, useToast } from "@/components/ui";
import { Hero, IconTile, PortalHeader, Ring, Surface } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { PlansNav } from "./parts";
import {
  logPeriodPatch, metaDocId, shortDate, submissionPatch, syllabusOf, syllabusTotals, topicComplete, topicPct, type Division, type SyllabusDoc, type Topic,
} from "./logic";

export function ProgressLog() {
  const toast = useToast();
  const { staffId, teaching } = useStaffProfile();
  const divisions = useCollection<SyllabusDoc>("tk_syllabus", teaching, [["teacherId", "==", staffId]]);
  const metas = useCollection<SyllabusDoc>("tk_syllabus_meta", teaching, [["teacherId", "==", staffId]]);
  const log = useMemo(() => syllabusOf(divisions.rows, metas.rows, staffId), [divisions.rows, metas.rows, staffId]);
  const [busy, setBusy] = useState(false);

  if (!teaching) return <EmptyState title="Only teachers keep a progress log" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!divisions.ready || !metas.ready) return <LoadingSkeleton variant="card" label="Loading the progress log…" />;

  const { meta } = log;
  const t = syllabusTotals(log.divisions, meta);
  const submitted = meta.status === "submitted";
  const due = shortDate(meta.due);

  async function toggle() {
    setBusy(true);
    const patch = submissionPatch(!submitted);
    try {
      if (log.metaExists) await metas.update(metaDocId(staffId), { ...patch, teacherId: staffId });
      else await metas.create({ id: metaDocId(staffId), ...patch, ord: Date.now() * 1000, teacherId: staffId });
      toast(submitted ? "Submission withdrawn" : "Progress log submitted to VP");
    } catch { toast("Could not save. Check your connection.", "error"); }
    finally { setBusy(false); }
  }
  async function logPeriod(d: Division, i: number) {
    const topic = d.topics[i]!;
    const patch = logPeriodPatch(d, i);
    if (!patch) { toast(`${topic.name} is already complete`); return; }
    try { await divisions.update(d.id, { ...patch, teacherId: staffId }); toast(`Logged 1 period for ${topic.name}`); }
    catch { toast("Could not save. Check your connection.", "error"); }
  }

  const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1";
  return <div className="space-y-6">
    <PortalHeader title="Syllabus progress log" subtitle="Log taught periods per topic and submit the log to the vice principal." icon={BarChart3} eyebrow="Teaching"
      actions={<Button variant={submitted ? "outline" : "primary"} className="max-sm:w-full" disabled={busy} onClick={toggle}>{submitted ? <Undo2 size={16} /> : <Send size={16} />}{submitted ? "Withdraw submission" : "Submit to VP for approval"}</Button>} />
    <PlansNav on="progress" />

    <Hero role="group" aria-label="Overall progress">
      <div className="flex flex-wrap items-center gap-5">
        <Ring value={t.pct} size={96} stroke={9} onDark label="Syllabus completion ring"><span className="text-2xl font-extrabold tabular-nums">{t.pct}%</span></Ring>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold tracking-[0.1em] text-white/70 uppercase">Overall progress</p>
          <p className="mt-1 text-sm text-white/85">{t.hours}h logged • {t.labs} lab &amp; practical sessions</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className={cn(pill, t.diff >= 0 ? "bg-[#D1FAE5] text-[#047857] ring-transparent" : "bg-[#FFE4E1] text-[#93000A] ring-transparent")}>{t.diff >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{t.diff >= 0 ? "+" : ""}{t.diff}% vs target ({meta.target}%)</span>
            {due && <span className={cn(pill, "bg-white/15 text-white ring-white/20")}><CalendarDays size={12} />Due {due}</span>}
          </div>
        </div>
      </div>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label="Syllabus completion" aria-valuenow={t.pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, t.pct)}%` }} />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
        <span className="min-w-0 flex-1 truncate text-white/75">Term 2 syllabus completion</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-secondary">{submitted ? <ShieldCheck size={14} /> : <PencilLine size={14} />}{submitted ? "Pending VP approval" : "Draft • not submitted"}</span>
      </div>
    </Hero>

    <section aria-label="Division logs" className="space-y-3">
      <div className="flex items-center gap-2.5">
        <IconTile icon={Layers} size={34} />
        <h2 className="text-[15px] font-bold">Division logs</h2>
        <Badge tone="brand">{log.divisions.length} {log.divisions.length === 1 ? "cohort" : "cohorts"}</Badge>
      </div>
      {!log.divisions.length ? <Surface><div className="grid place-items-center pt-6"><IconTile icon={Layers} tone="neutral" size={48} /></div><EmptyState title="No division logs yet" hint="Division logs appear here once your syllabus is set up for your classes." /></Surface>
        : <div className="grid gap-4 lg:grid-cols-2">{log.divisions.map((d) => <DivisionCard key={d.id} d={d} onLog={(i) => logPeriod(d, i)} />)}</div>}
    </section>
  </div>;
}

function DivisionCard({ d, onLog }: { d: Division; onLog: (i: number) => void }) {
  return <Surface className="p-4 sm:p-5" role="group" aria-label={`${d.cls} ${d.subject}`}>
    <div className="flex flex-wrap items-start gap-3">
      <IconTile icon={d.labs ? FlaskConical : Layers} tone={d.lag === 0 ? "brand" : "danger"} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate"><span className="text-base font-bold">{d.cls}</span><span className="text-on-surface-variant"> • {d.subject}</span></p>
        <p className="text-xs text-on-surface-variant">{d.remedial ?? `${d.hours}h taught • ${d.labs} practical labs`}</p>
      </div>
      <Badge tone={d.lag === 0 ? "success" : "danger"}>{d.lag === 0 ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}{d.lag === 0 ? "On schedule" : `Minor lag (-${d.lag} periods)`}</Badge>
    </div>
    <ul className="mt-4 space-y-2">{d.topics.map((t, i) => <li key={i}><TopicRow t={t} onLog={() => onLog(i)} /></li>)}</ul>
    {d.note && <p className="mt-3 flex gap-2 rounded-md bg-info-container/60 p-3 text-sm text-on-surface"><Info size={16} className="mt-0.5 shrink-0 text-secondary" />{d.note}</p>}
  </Surface>;
}

function TopicRow({ t, onLog }: { t: Topic; onLog: () => void }) {
  const complete = topicComplete(t);
  const Icon = complete ? CheckCircle2 : t.done === 0 ? Hourglass : Timer;
  const head = <div className="flex items-center gap-2.5">
    <IconTile icon={Icon} tone={complete ? "success" : t.done === 0 ? "neutral" : "brand"} size={30} />
    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t.name}</span>
    <span className={cn("text-xs font-bold whitespace-nowrap tabular-nums", complete ? "text-success" : "text-secondary")}>{complete ? `${t.done}/${t.total} (100%)` : `${topicPct(t)}% (${t.done}/${t.total})`}</span>
  </div>;
  if (complete) return <div aria-label={`${t.name} complete`} className="rounded-md bg-success-container/40 p-2.5">{head}</div>;
  return <button type="button" onClick={onLog} aria-label={`Log 1 period for ${t.name}`}
    className="block w-full cursor-pointer rounded-md border border-outline-variant/80 bg-surface-container-lowest p-2.5 text-left transition hover:border-secondary/40 hover:bg-info-container/40">
    {head}
    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-container-high"><div className="h-full rounded-full bg-secondary" style={{ width: `${t.total ? (t.done * 100) / t.total : 0}%` }} /></div>
    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
      <span className="truncate text-on-surface-variant">{t.done} periods done</span>
      <span className="truncate font-semibold text-secondary">{t.total - t.done} remaining • click to log 1</span>
    </div>
  </button>;
}
