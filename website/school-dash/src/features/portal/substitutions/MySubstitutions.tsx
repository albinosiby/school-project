"use client";
// /me/substitutions: duties where the teacher is the substitute (`ops_substitutions`), upcoming and past, with
// Accept / Decline writing only `status` (+ updatedAt / updatedBy) as the teacher app does.
import { CalendarClock, CheckCircle2, History, Hourglass, Replace, StickyNote, BookOpen, type LucideIcon } from "lucide-react";
import { IconTile, Panel, PortalHeader, StatTile, Surface } from "@/components/portal/kit";
import { Badge, Button, LoadingSkeleton, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { subStatus, type Substitution } from "@/features/ops/logic";
import { useCollection } from "@/lib/useCollection";
import { classIdLabel, todayIso, useTeachingData } from "../teaching";
import { canDecide, decisionPatch, groupSubstitutions, subTone, type SubDecision } from "./logic";

const monthOf = (iso: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { month: "short" }) : "");

function Empty({ icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return <div className="grid place-items-center gap-1.5 py-8 text-center">
    <IconTile icon={icon} tone="neutral" size={44} />
    <p className="mt-1.5 font-semibold">{title}</p>
    {hint && <p className="max-w-sm text-sm text-on-surface-variant">{hint}</p>}
  </div>;
}

export function MySubstitutions() {
  const toast = useToast();
  const data = useTeachingData();
  const subs = useCollection<Substitution>("ops_substitutions", data.teaching, [["substituteTeacherId", "==", data.staffId]]);
  const today = todayIso();
  if (!data.teaching) return <Surface className="p-6"><Empty icon={Replace} title="Only teachers have substitutions" hint="Your account is not a teaching account. Ask the school office if this is wrong." /></Surface>;
  if (!data.ready || !subs.ready) return <LoadingSkeleton variant="card" label="Loading substitutions…" />;
  const mine = subs.rows.filter((s) => s.substituteTeacherId === data.staffId);
  const { upcoming, past } = groupSubstitutions(mine, today);
  const awaiting = upcoming.filter((s) => subStatus(s.status) === "Assigned").length;
  const accepted = upcoming.filter((s) => subStatus(s.status) === "Accepted").length;

  async function decide(s: Substitution, status: SubDecision) {
    try { await subs.update(s.id, decisionPatch(status)); toast(`Substitution ${status.toLowerCase()} · ${classIdLabel(s.classId)} P${s.period} on ${s.date}`); }
    catch { toast("Could not update the substitution", "error"); }
  }

  const list = (rows: Substitution[], empty: string, isPast: boolean) => (rows.length ? <ul className="space-y-2.5">
    {rows.map((s) => {
      const st = subStatus(s.status);
      const decidable = canDecide(s, today);
      const isToday = s.date === today;
      return <li key={s.id} aria-label={`Substitution ${s.date} period ${s.period} ${classIdLabel(s.classId)}`}
        className={cn("flex flex-wrap items-start gap-3 rounded-lg border p-3.5 sm:flex-nowrap",
          decidable ? "border-warning/30 bg-warning-container/30" : "border-outline-variant/80 bg-surface-container-lowest")}>
        <span className={cn("grid size-14 shrink-0 place-content-center rounded-xl text-center",
          isPast ? "bg-surface-container text-on-surface-variant" : isToday ? "bg-secondary text-white" : "bg-info-container text-secondary")}>
          <span className="text-[10px] font-semibold uppercase leading-3 opacity-80">{s.day || monthOf(s.date)}</span>
          <span className="text-lg font-extrabold leading-6 tabular-nums">{s.date.slice(8, 10) || "—"}</span>
          <span className="text-[10px] font-medium leading-3 opacity-80">{monthOf(s.date)}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold">{classIdLabel(s.classId)} · Period {s.period}</p>
            <Badge tone={subTone(s.status)}>{st === "Assigned" ? "Pending" : st}</Badge>
            {isToday && <Badge tone="brand">Today</Badge>}
          </div>
          <p className="mt-0.5 text-sm text-on-surface-variant">{s.subject || "—"} · covering {data.staffName(s.absentTeacherId)}</p>
          <p className="text-xs text-outline">{s.date} · {s.day}</p>
          {(s.topic || s.note) && <div className="mt-2 space-y-1">
            {s.topic && <p className="flex items-start gap-1.5 text-sm text-on-surface-variant"><BookOpen size={14} className="mt-0.5 shrink-0 text-secondary" />Topic: {s.topic}</p>}
            {s.note && <p className="flex items-start gap-1.5 text-sm text-on-surface-variant"><StickyNote size={14} className="mt-0.5 shrink-0 text-warning" />Note: {s.note}</p>}
          </div>}
        </div>
        {decidable && <div className="flex w-full gap-2 sm:w-auto sm:shrink-0 sm:self-center">
          <Button size="sm" className="max-sm:flex-1" onClick={() => decide(s, "Accepted")}>Accept</Button>
          <Button size="sm" variant="outline" className="max-sm:flex-1" onClick={() => decide(s, "Declined")}>Decline</Button>
        </div>}
      </li>;
    })}
  </ul> : <Empty icon={isPast ? History : CalendarClock} title={empty} />);

  return <div className="space-y-6">
    <PortalHeader title="Substitutions" icon={Replace} eyebrow="Teaching" subtitle={`${awaiting} awaiting your answer`} />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label="Awaiting answer" value={awaiting} icon={Hourglass} tone={awaiting ? "warning" : "neutral"} />
      <StatTile label="Upcoming" value={upcoming.length} icon={CalendarClock} tone="brand" />
      <StatTile label="Accepted" value={accepted} icon={CheckCircle2} tone="success" />
      <StatTile label="Past" value={past.length} icon={History} tone="neutral" />
    </div>
    <div className="grid gap-5 lg:grid-cols-5">
      <Panel title="Upcoming" icon={CalendarClock} subtitle={`${upcoming.length} ${upcoming.length === 1 ? "duty" : "duties"}`} className="lg:col-span-3">
        {list(upcoming, "No upcoming substitutions", false)}
      </Panel>
      <Panel title="Past" icon={History} tone="neutral" subtitle={`${past.length} ${past.length === 1 ? "duty" : "duties"}`} className="lg:col-span-2">
        {list(past, "No past substitutions", true)}
      </Panel>
    </div>
  </div>;
}
