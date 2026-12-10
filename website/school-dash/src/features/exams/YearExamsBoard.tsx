"use client";
// Exams & Results → Timetables: every exam the school planned (each academic hierarchy's sittings, dated in the
// academic calendar), exam by exam, soonest first. Under each exam there is one row per grade, in the order of the
// school, with where it stands (not dated yet, coming up, going on, over) and whether its timetable has been made.
// A timetable is still made for a whole set of grades at once, so the grades of one set open the same timetable. The exam itself is already set up in Settings (classes, subjects, marks, dates), so nothing
// is created here: "Make timetable" opens ExamTimetablePage to set the timings and the day of each paper.
// The dates are changed in Settings → Academic Calendar.
import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, CalendarDays, CalendarPlus } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { toIso } from "@/features/dashboard/data";
import { workingDay } from "@/features/ops/classActivity";
import { readCalendar, readWeeklyOff, spanEnd, useSchoolGrades, useYearStructure, weeklyOffFromText } from "@/features/settings/academicStructure";
import { offDayOf, workingDates, yearExams, type YearExam } from "./examFromCalendar";
import type { Cycle } from "./types";

const CALENDAR = "/settings?section=calendar";
const STAGE: Record<NonNullable<Cycle["stage"]>, string> = {
  setup: "Setup", scheduled: "Scheduled", entry: "Marks entry open", tabulation: "Tabulation", published: "Results published", closed: "Closed",
};
const cycleText = (c: Cycle) => (c.stage ? STAGE[c.stage] : c.status);
const weekday = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
const gradeName = (g: string) => (/^\d+$/.test(g) ? `Grade ${g}` : g);
const live = (e: YearExam) => e.state === "ongoing" || e.state === "upcoming";
const month = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });

export function YearExamsBoard({ cycles }: { cycles: Cycle[] }) {
  const year = useYearStructure();
  const school = useSchoolGrades();
  const today = toIso(new Date());
  const all = useMemo(() => yearExams(year.hierarchies, cycles, today), [year.hierarchies, cycles, today]);
  if (!year.ready || !school.ready) return null;
  if (!year.hierarchies.length) return <Card className="p-5">
    <p className="font-semibold">No exams are planned for the year yet</p>
    <p className="mt-1 text-sm text-on-surface-variant">Set up the terms and exams of each set of grades in <Link href="/settings?section=year" className="font-semibold text-secondary hover:underline">Settings → Academic Year</Link>, then date them in the <Link href={CALENDAR} className="font-semibold text-secondary hover:underline">Academic Calendar</Link>. They show here, ready to create.</p>
  </Card>;

  const week = (year.config.rows.find((r) => r.id === "regional") as { workingWeek?: string } | undefined)?.workingWeek?.trim() || "Mon – Sat";
  const schoolOff = readWeeklyOff(year.calendar?.weeklyOff) ?? weeklyOffFromText(week, workingDay);
  const schoolHolidays = readCalendar({ holidays: year.calendar?.holidays }).holidays;
  const next = all.find(live);
  const toCreate = all.filter((e) => live(e) && (!e.cycle || e.cycle.status === "Draft")).length;
  // exam by exam (the same exam of every set of grades together): going on and coming up first, then not dated, then over
  const rank = (list: YearExam[]) => (list.some(live) ? 0 : list.some((e) => e.state === "undated") ? 1 : 2);
  const soonest = (list: YearExam[]) => list.filter((e) => e.span && (rank(list) === 2 || live(e))).map((e) => e.span!.start).sort()[0] ?? "";
  const names = [...new Set(all.map((e) => e.sitting.name))];
  const exams = names.map((name) => ({ name, list: all.filter((e) => e.sitting.name === name) }))
    .sort((a, b) => rank(a.list) - rank(b.list) || (rank(a.list) === 2 ? soonest(b.list).localeCompare(soonest(a.list)) : soonest(a.list).localeCompare(soonest(b.list))) || names.indexOf(a.name) - names.indexOf(b.name));

  const row = (e: YearExam, g: string) => {
    const of = gradeName(g);
    const days = e.span ? workingDates(e.span, offDayOf(e.h, schoolOff, schoolHolidays)).length : 0;
    const tone = e.state === "ongoing" ? "success" : e.state === "upcoming" ? "info" : e.state === "over" ? "neutral" : "warning";
    const whenText = e.state === "ongoing" ? "Going on" : e.state === "upcoming" ? (e.daysAway === 0 ? "Today" : e.daysAway === 1 ? "Tomorrow" : `In ${e.daysAway} days`) : e.state === "over" ? "Over" : "Not dated";
    return <li key={`${e.id}|${g}`} aria-label={`${e.sitting.name} of ${of}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
      <div className={cn("grid w-14 shrink-0 place-items-center rounded-lg py-1", e.span ? "bg-info-container text-secondary" : "border border-dashed border-outline-variant text-on-surface-variant")}>
        {e.span ? <><span className="text-[10px] font-semibold uppercase">{month(e.span.start)}</span><span className="text-lg font-bold leading-none">{Number(e.span.start.slice(8, 10))}</span><span className="text-[10px]">{weekday(e.span.start)}</span></>
          : <CalendarDays size={18} />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{of}<Badge tone={tone}>{whenText}</Badge></p>
        <p className="text-sm text-on-surface-variant">{e.sitting.termName}
          {e.span ? <> · {fmtDate(e.span.start)}{spanEnd(e.span) !== e.span.start ? ` – ${fmtDate(spanEnd(e.span))}` : ""} · {days} working day{days === 1 ? "" : "s"}</> : " · no dates in the academic calendar yet"}</p>
      </div>
      {(() => {
        const made = !!e.cycle && e.cycle.status !== "Draft";
        const href = `/exams/timetable?hierarchy=${encodeURIComponent(e.h.id)}&sitting=${encodeURIComponent(e.sitting.key)}&grade=${encodeURIComponent(g)}`;
        if (e.state === "over" && !made) return <Badge tone="neutral">No timetable was made</Badge>;
        if (!e.span) return <Link href={CALENDAR} aria-label={`Set the dates of ${e.sitting.name} of ${of}`}><Button size="sm" variant="outline"><CalendarPlus size={14} />Set dates</Button></Link>;
        return <>
          <Badge tone={made ? (e.cycle!.stage === "published" || e.cycle!.stage === "closed" ? "success" : "info") : "warning"}>{made ? cycleText(e.cycle!) : e.cycle ? "Timetable in draft" : "No timetable yet"}</Badge>
          <Link href={href} aria-label={`Timetable of ${e.sitting.name} of ${of}`}><Button size="sm" variant={made || e.state === "over" ? "outline" : "primary"}><CalendarClock size={14} />{made ? "Timetable" : e.cycle ? "Continue timetable" : "Make timetable"}</Button></Link>
          {made && <Link href={`/exams/${e.cycle!.id}?grade=${encodeURIComponent(g)}`} aria-label={`Open ${e.sitting.name} of ${of}`}><Button size="sm" variant="outline">Marks &amp; results<ArrowRight size={14} /></Button></Link>}
        </>;
      })()}
    </li>;
  };

  return <Card aria-label="Exams of the year" role="region">
    <CardHeader title="EXAM TIMETABLES" subtitle={next
      ? <>Next: <b>{next.sitting.name}</b>, {next.state === "ongoing" ? "going on now" : next.daysAway === 0 ? "today" : next.daysAway === 1 ? "tomorrow" : `in ${next.daysAway} days`}{toCreate ? ` · ${toCreate} coming up without a timetable` : ""}</>
      : "Each exam of the year, grade by grade, with its dates from the academic calendar"}
      actions={<Link href={CALENDAR}><Button size="sm" variant="ghost" className="text-secondary"><CalendarDays size={14} />Academic calendar</Button></Link>} />
    <div className="space-y-5 pb-4">
      {exams.map(({ name, list }) => {
        const rows = school.grades.flatMap((g) => list.filter((e) => e.h.grades.includes(g)).map((e) => ({ e, g })));
        return <section key={name} aria-label={name} className="space-y-2">
          <h4 className="px-5 text-sm font-semibold">{name} <span className="font-normal text-on-surface-variant">· {rows.length} grade{rows.length === 1 ? "" : "s"}</span></h4>
          <ul className="divide-y divide-outline-variant/50 border-y border-outline-variant/50">{rows.map(({ e, g }) => row(e, g))}</ul>
        </section>;
      })}
      {!all.length && <p className="px-5 text-sm text-on-surface-variant">The grades have no exams in their terms.</p>}
    </div>
  </Card>;
}
