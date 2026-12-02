"use client";
// /me/timetable: the teacher's day (teacher app timetable_screen.dart) and weekly grid (Mon–Sat × bell periods) of own
// `ops_periods` with substitution duties (`ops_substitutions`, substituteTeacherId == me, Assigned/Accepted) overlaid.
// Each class of today or an earlier day without a submitted register shows "Attendance not marked" and a Mark button
// (to /me/attendance with class, period and date preselected); the week strip and the calendar put a red dot on school
// days with attendance still to mark; the calendar picks one day or a range of days.
import { useState } from "react";
import Link from "next/link";
import { AlertCircle, BookOpen, CalendarClock, CalendarDays, CalendarRange, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, LayoutGrid, Replace, UserCheck, X } from "lucide-react";
import { Badge, Button, EmptyState, LoadingSkeleton } from "@/components/ui";
import { Callout, IconTile, Panel, PortalHeader, StatTile, Surface } from "@/components/portal/kit";
import type { AttRec } from "@/features/ops/logic";
import { TimetableBreakRow } from "@/features/ops/TimetableBreakRow";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { bellTimeline, classIdLabel, dayOfIso, useTeachingData, weekOf } from "../teaching";
import { CalendarDialog, type CalendarPick } from "../attendance/AttendanceCalendar";
import { addDays, countsOf, fmtDay, isoWeekday, mondayOfIso, schoolDaysIn, attendanceId } from "../attendance/logic";
import { useAttendanceFlags } from "../attendance/useAttendanceFlags";
import { cellLessons, lessonState, lessonsOn, markHref, needsMark, weekLessons, type Lesson } from "./logic";

function LessonItem({ lesson, room }: { lesson: Lesson; room?: string }) {
  return <li className={cn("space-y-1 break-words rounded-md px-2.5 py-2 ring-1", lesson.kind === "sub" ? "bg-warning-container/50 ring-warning/20" : "bg-info-container/40 ring-secondary/10")}>
    <p className="text-[13px] font-semibold leading-5">{lesson.subject || "Subject not assigned"}</p>
    <p className="text-xs font-medium text-secondary">{classIdLabel(lesson.classId)}</p>
    {lesson.kind === "sub" && <Badge tone={lesson.status === "Accepted" ? "success" : "warning"}>Substitution · {lesson.status}</Badge>}
    {(lesson.room || room) && <p className="text-xs text-on-surface-variant">Room {lesson.room || room}</p>}
  </li>;
}

type Data = ReturnType<typeof useTeachingData>;
type Flags = ReturnType<typeof useAttendanceFlags>;

/** One day's lessons as a timeline with the attendance state of each class. */
function DayTimeline({ date, data, flags, records, label }: { date: string; data: Data; flags: Flags; records: AttRec[]; label: string }) {
  const lessons = lessonsOn(date, data.periods, data.subs);
  const bells = bellTimeline(data.policy).periods;
  if (!lessons.length) return <div className="flex items-center gap-3 rounded-md bg-surface-container-low px-4 py-4 text-sm text-on-surface-variant"><IconTile icon={CalendarDays} tone="neutral" size={32} />No periods on this day.</div>;
  return <ol className="space-y-2.5" aria-label={label}>
    {lessons.map((l) => {
      const bell = bells.find((b) => b.period === l.period);
      const state = lessonState(date, bell, flags.clock);
      const rec = records.find((r) => r.id === attendanceId(date, l.classId, l.period));
      const submitted = !!rec && rec.submitted !== false && rec.deleted !== true;
      const todo = needsMark(date, l, state, flags.marked);
      const draft = todo && !!rec && rec.submitted === false;
      const c = submitted ? countsOf(rec) : undefined;
      const room = l.room || data.classOf(l.classId)?.room;
      return <li key={l.key} className={cn("relative overflow-hidden rounded-lg border bg-surface-container-lowest p-3.5 pl-4 transition-colors",
        state === "live" ? "border-secondary/40 bg-info-container/30 shadow-[0_10px_24px_-16px_rgb(47_79_216/0.6)]" : "border-outline-variant/70")}>
        <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", l.kind === "sub" ? "bg-warning" : "bg-secondary")} />
        <div className="flex items-start gap-3">
          <div className={cn("grid w-12 shrink-0 place-items-center rounded-md py-1.5 text-center tabular-nums", state === "live" ? "bg-secondary text-on-secondary" : l.kind === "sub" ? "bg-warning-container text-warning" : "bg-info-container text-secondary")}>
            <p className="text-sm font-extrabold leading-5">P{l.period}</p>{bell && <p className="text-[10px] font-medium opacity-80">{bell.from}</p>}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <p className="min-w-0 font-semibold">{l.subject || "Subject not assigned"}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              {l.kind === "sub" && <Badge tone="warning">Sub duty</Badge>}
              {state === "live" ? <Badge tone="brand">Now</Badge> : state === "done" ? <Badge tone="success">Done</Badge> : <Badge tone="neutral">Upcoming</Badge>}
            </div>
            </div>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              <span>P{l.period} · {l.subject || "—"} · {classIdLabel(l.classId)}</span>{room ? ` · Room ${room}` : ""}{c ? ` · Present ${c.present + c.late}/${c.total}` : ""}
            </p>
          </div>
        </div>
        {todo && <div className={cn("mt-3 flex flex-wrap items-center gap-2 rounded-md px-3 py-2", draft ? "bg-warning-container/60" : "bg-error-container/50")}>
          <AlertCircle size={15} className={draft ? "text-warning" : "text-error"} />
          <span className={cn("flex-1 text-xs font-semibold", draft ? "text-warning" : "text-error")}>{draft ? "Draft saved · not submitted" : "Attendance not marked"}</span>
          <Link href={markHref(date, l)} aria-label={`Mark attendance for ${classIdLabel(l.classId)} period ${l.period}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-secondary px-3 text-xs font-semibold text-on-secondary shadow-[0_8px_18px_-10px_rgb(47_79_216/0.9)] hover:bg-secondary-container">
            <UserCheck size={14} />{draft ? "Finish" : "Mark attendance"}
          </Link>
        </div>}
      </li>;
    })}
  </ol>;
}

export function MyTimetable() {
  const data = useTeachingData();
  const att = useCollection<AttRec>("ops_attendance", data.teaching);
  const flags = useAttendanceFlags(data, att.rows);
  const today = flags.clock.today;
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [calendar, setCalendar] = useState(false);
  const date = picked ?? today;
  if (!data.teaching) return <Surface><EmptyState title="Only teachers have a timetable" hint="Your account is not a teaching account. Ask the school office if this is wrong." /></Surface>;
  if (!data.ready || !att.ready) return <LoadingSkeleton variant="table" label="Loading your timetable…" />;

  const week = weekOf(date);
  const todayDay = dayOfIso(today);
  const lessons = weekLessons(data.periods, data.subs, date);
  const { periods, timeline } = bellTimeline(data.policy);
  const outside = lessons.filter((l) => !periods.some((slot) => slot.period === l.period) || !week.days.includes(l.day as never));
  const covers = lessons.filter((l) => l.kind === "sub").length;
  const workingDays = flags.clock.workingDays;
  const monday = mondayOfIso(date);
  const strip = workingDays.filter((d) => d <= 7).map((d) => addDays(monday, d - 1));
  const isToday = date === today;
  const missingOn = (d: string) => flags.missingOn(d).length > 0;
  const pick = (p: CalendarPick) => {
    setPicked(p.from);
    setRange(p.to ? { from: p.from, to: p.to } : null);
  };
  const dateLabel = range ? `${fmtDay(range.from)} – ${fmtDay(range.to)} ${range.to.slice(0, 4)}` : isToday ? `Today, ${fmtDay(date).slice(5)}` : `${fmtDay(date)} ${date.slice(0, 4)}`;
  const rangeDays = range ? schoolDaysIn(range.from, range.to, workingDays) : [];
  const rangeMissing = rangeDays.filter(missingOn).length;
  const dayCount = lessonsOn(date, data.periods, data.subs).length;
  const todayCount = lessonsOn(today, data.periods, data.subs).length;

  return <div className="space-y-5">
    <PortalHeader title="My timetable" icon={CalendarDays} eyebrow="Teaching"
      subtitle={`Week of ${week.from} · ${lessons.length - covers} lessons${covers ? ` · ${covers} substitution${covers === 1 ? "" : "s"}` : ""}`} />

    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatTile label="Lessons this week" value={lessons.length - covers} icon={BookOpen} />
      <StatTile label="Today" value={workingDays.includes(isoWeekday(today)) ? todayCount : 0} icon={CalendarClock} tone="purple" sub={todayDay} />
      <StatTile label="Substitutions" value={covers} icon={Replace} tone={covers ? "warning" : "neutral"} href="/me/substitutions" />
      <StatTile label="Days to mark" value={flags.allMissing.length} icon={ClipboardCheck} tone={flags.allMissing.length ? "danger" : "success"} sub={flags.allMissing.length ? "Registers pending" : "All caught up"} />
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-haspopup="dialog" onClick={() => setCalendar(true)} aria-label={`Calendar: ${dateLabel}`}
        className="flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg border border-outline-variant/80 bg-surface-container-lowest px-2 pr-3 text-left shadow-card transition-colors hover:border-secondary/30 sm:max-w-sm">
        <IconTile icon={CalendarDays} size={34} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{dateLabel}</span>
        <ChevronDown size={16} className="text-outline" />
      </button>
      {(range || !isToday) && <Button variant="outline" onClick={() => { setPicked(null); setRange(null); }}>Today</Button>}
      {flags.allMissing.length > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-error-container px-3 py-1.5 text-xs font-semibold text-error">
        <span aria-hidden className="size-1.5 rounded-full bg-error" />{flags.allMissing.length} {flags.allMissing.length === 1 ? "day" : "days"} to mark
      </span>}
    </div>

    {range ? <Panel aria-label="Selected days" icon={CalendarRange} title={`${rangeDays.length} school ${rangeDays.length === 1 ? "day" : "days"}`}
      subtitle={<span className={rangeMissing ? "font-semibold text-error" : "font-semibold text-success"}>{rangeMissing ? `${rangeMissing} ${rangeMissing === 1 ? "day has" : "days have"} attendance to mark` : "All attendance marked"}</span>}
      actions={<Button variant="ghost" size="sm" onClick={() => setRange(null)}><X size={14} />Clear</Button>}>
      <div className="space-y-4">
        {rangeDays.map((d) => <section key={d} aria-label={fmtDay(d)} className="space-y-2.5">
          <button type="button" onClick={() => { setRange(null); setPicked(d); }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md bg-surface-container-low px-3 py-2.5 text-left transition-colors hover:bg-surface-container">
            <span className={cn("font-semibold", d === today && "text-secondary")}>{fmtDay(d)}{d === today ? " · Today" : ""}</span>
            <span className="text-xs text-on-surface-variant">{lessonsOn(d, data.periods, data.subs).length} periods</span>
            <span className="flex-1" />
            {missingOn(d) && <Badge tone="danger">To mark</Badge>}
            <ChevronRight size={16} className="text-outline" />
          </button>
          <DayTimeline date={d} data={data} flags={flags} records={att.rows} label={`Lessons on ${fmtDay(d)}`} />
        </section>)}
      </div>
    </Panel> : <Panel aria-label="Daily view" icon={CalendarClock} tone="purple" title={isToday ? `Today · ${todayDay} ${today}` : `${fmtDay(date)} ${date.slice(0, 4)}`}
      subtitle={workingDays.includes(isoWeekday(date)) ? (dayCount ? `${dayCount} ${dayCount === 1 ? "lesson" : "lessons"}` : "No lessons") : "Not a school day"}
      actions={missingOn(date) ? <Badge tone="danger">Attendance to mark</Badge> : date <= today && dayCount ? <Badge tone="success"><CheckCircle2 size={12} />Marked</Badge> : undefined}>
      <div className="mb-4 flex items-center gap-1 rounded-lg bg-surface-container-low p-1.5">
        <Button variant="ghost" size="sm" aria-label="Previous week" onClick={() => setPicked(addDays(date, -7))}><ChevronLeft size={16} /></Button>
        <ul className="grid min-w-0 flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${strip.length || 1}, minmax(0, 1fr))` }} aria-label="Week">
          {strip.map((d) => {
            const on = d === date, dot = missingOn(d), count = lessonsOn(d, data.periods, data.subs).length;
            return <li key={d}>
              <button type="button" onClick={() => setPicked(d)} aria-pressed={on}
                aria-label={`${fmtDay(d)}, ${count} periods${d === today ? ", today" : ""}${dot ? ", attendance not marked" : ""}`}
                className={cn("relative flex w-full cursor-pointer flex-col items-center rounded-md py-2 transition-all",
                  on ? "bg-secondary text-on-secondary shadow-[0_8px_18px_-10px_rgb(47_79_216/0.9)]" : d === today ? "bg-surface-container-lowest text-secondary ring-1 ring-secondary/25" : "hover:bg-surface-container-lowest")}>
                <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">{fmtDay(d).slice(0, 3)}</span>
                <span className="text-lg font-bold tabular-nums leading-6">{Number(d.slice(8))}</span>
                <span className="text-[10px] opacity-75">{count}p</span>
                {dot && <span data-testid={`missing-${d}`} aria-hidden className={cn("absolute right-1.5 top-1.5 size-2 rounded-full ring-2", on ? "bg-error-container ring-secondary" : "bg-error ring-surface-container-low")} />}
              </button>
            </li>;
          })}
        </ul>
        <Button variant="ghost" size="sm" aria-label="Next week" onClick={() => setPicked(addDays(date, 7))}><ChevronRight size={16} /></Button>
      </div>
      <DayTimeline date={date} data={data} flags={flags} records={att.rows} label={isToday ? "Today's lessons" : `Lessons on ${fmtDay(date)}`} />
    </Panel>}

    <Panel aria-label="Weekly timetable" title="Weekly grid" subtitle={`${week.from} – ${week.to}`} icon={LayoutGrid} className="overflow-hidden" bodyClassName="!px-0 !pb-0">
      {!lessons.length && <EmptyState title="No lessons this week" hint="Your periods appear here once the school publishes the master timetable." />}
      {lessons.length > 0 && <div className="overflow-x-auto">
        <table aria-label="My weekly timetable" className="w-full min-w-[900px] table-fixed border-collapse text-left text-sm">
          <thead className="border-y border-outline-variant/60 bg-surface-container-low text-xs text-on-surface-variant">
            <tr><th scope="col" className="w-32 p-3">Period / time</th>
              {week.days.map((day) => <th key={day} scope="col" className={cn("p-3 font-semibold", week.dates[day] === today && "text-secondary")}>
                <span className="inline-flex items-center gap-1">{day}{missingOn(week.dates[day]) && <span aria-label="attendance not marked" className="size-1.5 rounded-full bg-error" />}</span>
                <div className="font-normal tabular-nums">{week.dates[day]}</div></th>)}</tr>
          </thead>
          <tbody>{timeline.map((entry) => {
            if (entry.kind === "break") return <TimetableBreakRow key={`break:${entry.row.from}`} slot={entry.row} columns={week.days.length + 1} />;
            const { period, from, to } = entry.row;
            return <tr key={period} className="border-b border-outline-variant/40 last:border-0">
              <th scope="row" className="p-3 align-top font-semibold">Period {period}<div className="mt-1 text-xs font-normal tabular-nums text-on-surface-variant">{from}–{to}</div></th>
              {week.days.map((day) => {
                const rows = cellLessons(lessons, day, period);
                return <td key={day} className={cn("border-l border-outline-variant/30 p-2 align-top", week.dates[day] === today && "bg-info-container/20")}>
                  {rows.length ? <ul className="space-y-2">{rows.map((l) => <LessonItem key={l.key} lesson={l} room={data.classOf(l.classId)?.room} />)}</ul> : <span className="block px-2.5 py-2 text-xs text-outline">Free</span>}
                </td>;
              })}
            </tr>;
          })}</tbody>
        </table>
      </div>}
      {outside.length > 0 && <p role="note" className="m-5 rounded-md bg-warning-container/60 p-3 text-sm text-on-surface-variant">
        {outside.length} {outside.length === 1 ? "lesson is" : "lessons are"} outside the school bell schedule: {outside.map((l) => `${l.day} P${l.period} ${l.subject}`).join(", ")}.
      </p>}
    </Panel>
    <Callout icon={Replace} tone="warning">Substitution duties can be accepted or declined under <Link href="/me/substitutions" className="font-semibold text-secondary hover:underline">Substitutions</Link>.</Callout>
    <CalendarDialog open={calendar} onClose={() => setCalendar(false)} from={range?.from ?? date} to={range?.to} today={today}
      workingDays={workingDays} missing={missingOn} onApply={pick} />
  </div>;
}
