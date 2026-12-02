"use client";
// /me/assignments: every assignment across the teacher's classes (assignments_screen.dart): what needs reviewing,
// what is due, what is scheduled and what is closed. A card opens the assignment; "New assignment" opens the form.
import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, MessageSquareText, Paperclip, Plus } from "lucide-react";
import { Badge, EmptyState, LoadingSkeleton } from "@/components/ui";
import { Hero, IconTile, PortalHeader, PortalTabs, Surface } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { classIdLabel, todayIso } from "../teaching";
import { useAssignments } from "./useAssignments";
import {
  TABS, assignmentBoard, assignmentItems, attachmentsOf, badgeTone, cardLine, daysLeft, groupActive, isGraded, maxMarksOf, monthShort,
  type Item, type Tab,
} from "./logic";

const EMPTY: Record<Tab, [string, string]> = {
  active: ["No active assignments", "Use New assignment to set one for a class."],
  review: ["Nothing to review", "Hand-ins waiting for marks show here."],
  upcoming: ["Nothing scheduled", "Assignments set to publish later show here."],
  closed: ["No closed assignments", "Use New assignment to set one for a class."],
};

export function AssignmentsView() {
  const { data, rows, rosterOf, ready } = useAssignments();
  const today = todayIso();
  const [tab, setTab] = useState<Tab>("active");
  const [classId, setClassId] = useState("");
  const everyone = useMemo(() => data.students.map((s) => ({ id: s.id, name: s.name, roll: s.roll })), [data.students]);
  const all = useMemo(() => assignmentItems(rows, rosterOf, everyone), [rows, rosterOf, everyone]);

  if (!data.teaching) return <EmptyState title="Only teachers have assignments" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!ready) return <LoadingSkeleton variant="table" label="Loading assignments…" />;

  const usedClasses = [...new Set(all.map((a) => a.hw.classId))].sort();
  const mine = all.filter((a) => !classId || a.hw.classId === classId);
  const board = assignmentBoard(mine, today);
  const list = board.lists[tab];
  const newHref = classId ? `/me/assignments/new?classId=${encodeURIComponent(classId)}` : "/me/assignments/new";
  const firstReview = board.lists.review[0];

  return <div className="space-y-6">
    <PortalHeader title="Assignments" icon={ClipboardList} subtitle={`${board.active} active • ${board.toReview} to review`}
      actions={data.classIds.length ? <Link href={newHref} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-secondary px-4 text-sm font-semibold text-on-secondary shadow-card transition hover:bg-secondary-container sm:w-auto"><Plus size={16} />New assignment</Link> : undefined} />

    <Hero role="region" aria-label="Overview">
      <div className="flex flex-wrap items-center gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20"><MessageSquareText size={24} /></span>
        <div className="flex min-w-0 flex-1 items-end gap-2.5">
          <p className="text-[40px] leading-none font-extrabold tracking-tight tabular-nums">{board.toReview}</p>
          <p className="pb-1 text-sm font-semibold text-white/85">{board.toReview === 1 ? "hand-in to review" : "hand-ins to review"}</p>
        </div>
        {firstReview && <Link href={`/me/assignments/${firstReview.hw.id}?filter=toGrade`} className="inline-flex items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-bold text-secondary shadow-sm transition hover:bg-white/90">Review<ChevronRight size={16} /></Link>}
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2.5">
        {([["Active", board.active, false], ["Due this week", board.dueWeek, false], ["Late hand-ins", board.late, board.late > 0]] as const).map(([label, v, warn]) =>
          <div key={label} className="flex min-w-0 flex-col-reverse rounded-lg bg-white/12 px-3.5 py-2.5 ring-1 ring-white/15 backdrop-blur-sm">
            <dd className={cn("text-xl font-bold tabular-nums", warn ? "text-[#FDE68A]" : "text-white")}>{v}</dd>
            <dt className="truncate text-[11px] font-medium text-white/75">{label}</dt>
          </div>)}
      </dl>
    </Hero>

    {usedClasses.length > 1 && <div role="group" aria-label="Class filter" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {[["", "All classes"], ...usedClasses.map((id) => [id, `Class ${classIdLabel(id)}`])].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={classId === id} onClick={() => setClassId(id!)}
          className={cn("shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
            classId === id ? "border-secondary bg-secondary text-on-secondary shadow-sm" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-secondary/40 hover:text-on-surface")}>{label}</button>)}
    </div>}

    <PortalTabs label="Assignments" items={TABS.map(([id, label]) => ({ id, label, count: board.lists[id].length }))} value={tab} onChange={setTab} />

    {!list.length ? <Surface className="py-4"><div className="flex justify-center pt-6"><IconTile icon={tab === "review" ? CheckCircle2 : tab === "upcoming" ? CalendarClock : ClipboardList} tone="neutral" size={48} /></div><EmptyState title={EMPTY[tab][0]} hint={EMPTY[tab][1]} /></Surface>
      : tab === "active" ? groupActive(list, today).map((g) => <section key={g.group} aria-label={g.group} className="space-y-3">
        <h2 className={cn("flex items-center gap-1.5 px-0.5 text-[11px] font-bold tracking-[0.08em] uppercase", g.group === "Overdue" ? "text-error" : "text-on-surface-variant")}>
          {g.group === "Overdue" && <AlertTriangle size={13} aria-hidden />}{g.group} <span className="rounded-full bg-surface-container-high px-1.5 text-[10px] text-on-surface-variant">{g.items.length}</span></h2>
        <div className="grid gap-3 lg:grid-cols-2">{g.items.map((a) => <AssignmentCard key={a.hw.id} a={a} today={today} />)}</div>
      </section>)
      : <div className="grid gap-3 lg:grid-cols-2">{list.map((a) => <AssignmentCard key={a.hw.id} a={a} today={today} />)}</div>}
  </div>;
}

const BADGE = {
  upcoming: "bg-[#EDE9FE] text-[#7C3AED]", closed: "bg-surface-container text-on-surface-variant",
  overdue: "bg-error-container text-error", soon: "bg-warning-container text-warning", brand: "bg-info-container text-secondary",
};

function AssignmentCard({ a, today }: { a: Item; today: string }) {
  const { hw: h, stats: st } = a;
  const tone = badgeTone(a, today);
  const due = /^\d{4}-\d{2}-(\d{2})/.exec(h.due ?? "");
  const left = daysLeft(h.due, today);
  const files = attachmentsOf(h).length;
  const pct = (n: number) => (st.total ? (n * 100) / st.total : 0);
  return <Link href={`/me/assignments/${h.id}`} aria-label={`Assignment ${h.title}`}
    className="group flex flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card transition hover:-translate-y-0.5 hover:border-secondary/30 hover:shadow-[0_12px_28px_-14px_rgb(15_23_42/0.22)]">
    <div className="flex items-start gap-3.5">
      <div className={cn("grid w-13 shrink-0 place-items-center rounded-[14px] py-2 text-center", BADGE[tone])} aria-hidden>
        <span className="text-xl leading-tight font-extrabold tabular-nums">{due ? Number(due[1]) : "—"}</span>
        <span className="text-[10px] font-bold tracking-wide uppercase">{due ? monthShort(h.due) : ""}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-bold tracking-[0.06em] text-on-surface-variant uppercase">{[`Class ${classIdLabel(h.classId)}`, h.subject].filter(Boolean).join(" • ")}</p>
        <p className="mt-0.5 line-clamp-2 text-[15px] leading-snug font-bold text-on-surface">{h.title}</p>
        <p className={cn("mt-0.5 text-xs font-semibold", a.phase === "upcoming" ? "text-[#7C3AED]" : a.phase === "active" && left !== null && left < 0 ? "text-error" : "text-on-surface-variant")}>{cardLine(a, today)}</p>
      </div>
      <ChevronRight size={18} className="mt-1 shrink-0 text-outline transition-transform group-hover:translate-x-0.5 group-hover:text-secondary" />
    </div>
    {a.phase !== "upcoming" && <div className="mt-4 rounded-md bg-surface-container-low px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-container-high" role="progressbar" aria-label="Handed in" aria-valuenow={Math.round(pct(st.turnedIn))} aria-valuemin={0} aria-valuemax={100}>
          <div className="absolute inset-y-0 left-0 rounded-full bg-secondary/35" style={{ width: `${pct(st.turnedIn)}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-success" style={{ width: `${pct(st.graded)}%` }} />
        </div>
        <span className="text-xs font-semibold whitespace-nowrap text-on-surface tabular-nums">{st.turnedIn}/{st.total} handed in</span>
      </div>
    </div>}
    <div className="mt-3 flex flex-wrap gap-1.5">
      {st.toGrade > 0 && <Badge tone="warning"><MessageSquareText size={12} />{st.toGrade} to review</Badge>}
      {st.late > 0 && <Badge tone="danger">{st.late} late</Badge>}
      {a.phase !== "upcoming" && st.graded > 0 && <Badge tone="success">{st.graded} graded</Badge>}
      <Badge>{isGraded(h) ? `Out of ${maxMarksOf(h)}` : "Not graded"}</Badge>
      {files > 0 && <Badge><Paperclip size={12} />{files} {files === 1 ? "file" : "files"}</Badge>}
    </div>
  </Link>;
}
