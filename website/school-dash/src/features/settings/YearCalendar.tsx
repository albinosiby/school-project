"use client";
// The school's academic calendar, as a month calendar laid out week by week. Exams (amber) and holidays (green) are
// bars that run from their first day to their last, like a timeline: a holiday runs across the weekly offs inside it,
// an exam breaks on those between its first and last day (nothing is sat on an off day): the off days of its own grades,
// so an exam of grades that work on Saturdays runs across Saturday. The milestones of the year (blue: the academic year and each
// term or semester beginning and ending) are labels on their first and last day. Weekly offs are greyed out; a day that
// is off for some grades and working for others is tinted (violet: working for some grades; rose: off for some).
// Beside it, the month's list. Any month can be shown; tap a day to list only that day.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { monthGrid, MONTHS, toIso } from "@/features/dashboard/data";
import { spanEnd, type CalendarEntry } from "./academicStructure";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
type Year = { start: string; end: string } | null;
type Tone = "exam" | "holiday" | "event" | "meeting" | "live" | "milestone";
type BarTone = Exclude<Tone, "milestone">;
/** What a day shows: one label per thing on it. */
type Item = { key: string; text: string; tag?: string; tone: Tone; start: string; end: string };

const TONE: Record<Tone, { chip: string; dot: string; name: string }> = {
  exam: { chip: "bg-warning-container text-on-surface", dot: "bg-warning", name: "Exam" },
  holiday: { chip: "bg-success-container text-success", dot: "bg-success", name: "Holiday" },
  event: { chip: "bg-violet-100 text-violet-800", dot: "bg-violet-500", name: "Event" },
  meeting: { chip: "bg-sky-100 text-sky-800", dot: "bg-sky-500", name: "Meeting" },
  live: { chip: "bg-pink-100 text-pink-800", dot: "bg-pink-500", name: "Live class" },
  milestone: { chip: "bg-info-container text-secondary", dot: "bg-secondary", name: "Term / year" },
};

/** The things on a day: an exam or holiday on each of its days (an exam only on working days), a term or the year only
 *  on its first and last day ("… begins", "… ends"; a one-day thing once). */
function itemsOn(day: string, entries: CalendarEntry[], year: Year, working: (iso: string, e: CalendarEntry) => boolean): Item[] {
  const items: Item[] = [];
  if (day === year?.start) items.push({ key: "year:start", text: "Academic year begins", tone: "milestone", start: day, end: "" });
  if (day === year?.end) items.push({ key: "year:end", text: "Academic year ends", tone: "milestone", start: day, end: "" });
  for (const e of entries) {
    const last = spanEnd(e);
    if (day < e.start || day > last) continue;
    const tone: Tone = e.kind === "term" ? "milestone" : e.kind;
    const span = { start: e.start, end: last !== e.start ? last : "" };
    if (tone !== "milestone") { if (tone !== "exam" || working(day, e) || day === e.start || day === last) items.push({ key: e.key, text: e.label, tag: e.tag, tone, ...span }); continue; }
    if (last === e.start) { if (day === e.start) items.push({ key: e.key, text: e.label, tag: e.tag, tone, ...span }); continue; }
    if (day === e.start) items.push({ key: e.key + ":start", text: `${e.label} begins`, tag: e.tag, tone, ...span });
    if (day === last) items.push({ key: e.key + ":end", text: `${e.label} ends`, tag: e.tag, tone, ...span });
  }
  const order: Record<Tone, number> = { holiday: 0, exam: 1, event: 2, meeting: 3, live: 4, milestone: 5 };
  return items.sort((a, b) => order[a.tone] - order[b.tone]);
}
const itemText = (i: Item) => (i.tag ? `${i.text} · ${i.tag}` : i.text);
/** A bar of an exam or holiday across one week row: from column `col`, `len` days, on line `lane`. */
type Bar = Item & { col: number; len: number; lane: number; head: boolean; tail: boolean };
const LANES = 3;
function weekBars(week: { iso: string; inMonth: boolean }[], entries: CalendarEntry[], working: (iso: string, e: CalendarEntry) => boolean): Bar[] {
  const bars: Omit<Bar, "lane">[] = [];
  for (const e of entries) {
    if (e.kind === "term") continue;
    const last = spanEnd(e);
    // a holiday runs across off days; an exam breaks on those between its first and last day
    const sat = (iso: string) => e.kind !== "exam" || working(iso, e) || iso === e.start || iso === last;
    let run: number | null = null;
    week.forEach((c, col) => {
      const on = c.inMonth && c.iso >= e.start && c.iso <= last && sat(c.iso);
      if (on && run === null) run = col;
      const next = week[col + 1];
      const nextOn = !!next && next.inMonth && next.iso >= e.start && next.iso <= last && sat(next.iso);
      if (on && !nextOn && run !== null) {
        bars.push({ key: `${e.key}@${week[run]!.iso}`, text: e.label, tag: e.tag, tone: e.kind as BarTone, start: e.start, end: last !== e.start ? last : "",
          col: run, len: col - run + 1, head: week[run]!.iso === e.start, tail: c.iso === last });
        run = null;
      }
    });
  }
  // holidays first, then longer bars, each on the first line free from its first day
  bars.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "holiday" ? -1 : 1) || b.len - a.len || a.col - b.col);
  const ends: number[] = [];
  return bars.map((b) => {
    let lane = ends.findIndex((end) => end < b.col);
    if (lane < 0) { lane = ends.length; ends.push(-1); }
    ends[lane] = b.col + b.len - 1;
    return { ...b, lane };
  });
}
const BAR: Record<BarTone, string> = {
  event: "bg-violet-100 text-violet-800 border-violet-500",
  meeting: "bg-sky-100 text-sky-800 border-sky-500",
  live: "bg-pink-100 text-pink-800 border-pink-500",
  exam: "bg-warning-container text-on-surface border-warning",
  holiday: "bg-success-container text-success border-success",
};

const when = (i: Item) => (i.end && i.end !== i.start ? `${fmtDate(i.start)} – ${fmtDate(i.end)}` : fmtDate(i.start));

export function YearCalendar({ entries, year, title, isWorkingDay = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay() !== 0, workingWeek = "Off on every Sunday", notes = () => [], onEditWeek, worksFor }: {
  entries: CalendarEntry[]; year: Year; title: string;
  /** whether the school works on a date (its working week); the other days are weekly offs */
  isWorkingDay?: (iso: string) => boolean;
  /** the weekly offs in words, e.g. "Off on every Sunday and the 2nd & 4th Saturday" */
  workingWeek?: string;
  /** more about a date, e.g. "Off for Senior" when a set of grades has its own working days */
  notes?: (iso: string) => string[];
  /** opens the working days to change them */
  onEditWeek?: () => void;
  /** whether the grades of an exam work on a date (they may work when the school is off); default: the school's week */
  worksFor?: (iso: string, e: CalendarEntry) => boolean;
}) {
  const today = toIso(new Date());
  const first = year && (today < year.start || today > year.end) ? year.start : today;
  const [at, setAt] = useState({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 });
  const [picked, setPicked] = useState<string | null>(null);
  const move = (step: number) => { setPicked(null); setAt(({ y, m }) => { const n = y * 12 + m + step; return { y: Math.floor(n / 12), m: n % 12 }; }); };
  const goTo = (iso: string) => { setPicked(null); setAt({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 }); };
  const works = (iso: string, e: CalendarEntry) => (worksFor ? worksFor(iso, e) : isWorkingDay(iso));
  const cells = monthGrid(at.y, at.m);
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const monthName = `${MONTHS[at.m]} ${at.y}`;

  // the month's list: each thing once (a holiday of 5 days is one line), in date order; or the picked day's
  const seen = new Set<string>();
  const whole = (i: Item) => (picked ? i : { ...i, key: i.key.replace(/:(start|end)$/, ""), text: i.text.replace(/ (begins|ends)$/, "") });
  const list = (picked ? [picked] : cells.filter((c) => c.inMonth).map((c) => c.iso))
    .flatMap((day) => itemsOn(day, entries, year, works).map((i) => ({ day, i: i.key.startsWith("year:") ? i : whole(i) })))
    .filter(({ i }) => !seen.has(i.key) && seen.add(i.key));
  const differing = cells.filter((c) => c.inMonth).flatMap((c) => notes(c.iso).map((n) => ({ iso: c.iso, n })));
  const hasNotes = differing.length > 0;
  const pickedNotes = picked ? notes(picked) : [];
  const offs = cells.filter((c) => c.inMonth && !isWorkingDay(c.iso)).length;

  return <div aria-label={title} className="grid gap-4 lg:grid-cols-[1fr_18rem]">
    <section aria-label={monthName} className="min-w-0 rounded-xl border border-outline-variant/60">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 p-3">
        <h4 className="text-lg font-semibold">{monthName}</h4>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => goTo(today)}>Today</Button>
          <Button size="sm" variant="outline" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={16} /></Button>
          <Button size="sm" variant="outline" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={16} /></Button>
        </div>
      </header>
      <div className="overflow-x-auto">
        <div className="min-w-[560px]">
          <div className="grid grid-cols-7">{WEEK.map((d) => <span key={d} className="border-b border-outline-variant/60 py-2 text-center text-xs font-semibold text-on-surface-variant">{d}</span>)}</div>
          {weeks.map((week, w) => {
            const bars = weekBars(week, entries, works);
            const shown = bars.filter((b) => b.lane < LANES);
            const lanes = Math.max(0, ...shown.map((b) => b.lane + 1));
            return <div key={week[0]!.iso} className={cn("relative grid grid-cols-7", w < weeks.length - 1 && "border-b border-outline-variant/40")}>
              {week.map((cell, i) => {
                const items = itemsOn(cell.iso, entries, year, works);
                const marks = items.filter((x) => x.tone === "milestone");
                const hidden = bars.filter((b) => b.lane >= LANES && i >= b.col && i < b.col + b.len).length + Math.max(0, marks.length - 2);
                const isToday = cell.iso === today;
                const off = !isWorkingDay(cell.iso);
                const extra = cell.inMonth ? notes(cell.iso) : [];
                const someWork = extra.some((n) => n.startsWith("Working for")), someOff = extra.some((n) => n.startsWith("Off for"));
                const parts = [off && "Weekly off", ...extra, ...items.map(itemText)].filter(Boolean);
                return <button key={cell.iso} type="button" onClick={() => setPicked(picked === cell.iso ? null : cell.iso)}
                  aria-label={`${fmtDate(cell.iso)}${parts.length ? `: ${parts.join(", ")}` : ""}`} aria-pressed={picked === cell.iso}
                  className={cn("flex min-h-24 flex-col gap-1 border-outline-variant/40 p-1.5 text-left hover:bg-surface-container-low",
                    i < 6 && "border-r", off && cell.inMonth && "bg-surface-container text-on-surface-variant",
                    someWork && "bg-violet-50 shadow-[inset_3px_0_0_var(--color-violet-500)]", someOff && "bg-rose-50 shadow-[inset_3px_0_0_var(--color-rose-400)]",
                    picked === cell.iso && "bg-info-container/40 hover:bg-info-container/40")}>
                  <span className="flex items-center justify-between gap-1">
                    <span className={cn("grid size-6 place-items-center rounded-full text-xs",
                      !cell.inMonth && "text-outline", isToday && "bg-secondary font-semibold text-on-secondary")}>{cell.day}</span>
                    {off && cell.inMonth && !someWork && <span className="text-[10px] uppercase tracking-wide text-outline">Off</span>}
                  </span>
                  {lanes > 0 && <span aria-hidden className="shrink-0" style={{ height: lanes * 22 }} />}
                  {extra.map((n) => <span key={n} title={n} className={cn("break-words rounded px-1.5 py-0.5 text-[11px] font-medium leading-tight",
                    n.startsWith("Working for") ? "bg-violet-100 text-violet-800" : "bg-rose-100 text-rose-800")}>{n}</span>)}
                  {cell.inMonth && marks.slice(0, 2).map((item) => <span key={item.key} className={cn("truncate rounded px-1.5 py-0.5 text-[11px] font-medium", TONE.milestone.chip)}>{item.text}</span>)}
                  {cell.inMonth && hidden > 0 && <span className="px-1 text-[11px] font-medium text-on-surface-variant">+{hidden} more</span>}
                </button>;
              })}
              {shown.map((b) => <span key={b.key} aria-hidden title={itemText(b)}
                className={cn("pointer-events-none absolute flex h-5 items-center truncate px-1.5 text-[11px] font-medium", BAR[b.tone as BarTone],
                  b.head && "rounded-l-md border-l-[3px]", b.tail && "rounded-r-md")}
                style={{ top: 34 + b.lane * 22, left: `calc(${(b.col * 100) / 7}% + ${b.head ? 4 : 0}px)`, width: `calc(${(b.len * 100) / 7}% - ${(b.head ? 4 : 0) + (b.tail ? 4 : 0)}px)` }}>
                {b.head ? "" : "… "}{b.text}{b.tag ? <span className="ml-1 font-normal opacity-75">· {b.tag}</span> : null}</span>)}
            </div>;
          })}
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-4 border-t border-outline-variant/60 p-3 text-xs text-on-surface-variant">
        {(["exam", "holiday", ...(["event", "meeting", "live"] as const).filter((k) => entries.some((e) => e.kind === k)), "milestone"] as const).map((t) => <span key={t} className="flex items-center gap-1.5"><span className={cn("size-2.5 rounded-full", TONE[t].dot)} />{TONE[t].name}</span>)}
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-surface-container ring-1 ring-outline-variant" />Weekly off</span>
        {hasNotes && <>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-violet-100 ring-1 ring-violet-500" />Working for some grades</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-rose-100 ring-1 ring-rose-400" />Off for some grades</span>
        </>}
        <span className="ml-auto">{workingWeek}{onEditWeek && <> · <button type="button" className="font-semibold text-secondary hover:underline" onClick={onEditWeek}>Change</button></>}</span>
      </footer>
    </section>

    <aside aria-label={picked ? `On ${fmtDate(picked)}` : `In ${monthName}`} className="space-y-3 rounded-xl border border-outline-variant/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">{picked ? fmtDate(picked) : `In ${MONTHS[at.m]}`}</h4>
        {picked && <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>Whole month</Button>}
      </div>
      {picked && (!isWorkingDay(picked) || pickedNotes.length > 0) && <ul className="space-y-2">
        {!isWorkingDay(picked) && <li className="flex gap-2 text-sm"><span className="mt-1.5 size-2.5 shrink-0 rounded-sm bg-surface-container ring-1 ring-outline-variant" />
          <p className="font-medium">Weekly off{pickedNotes.length ? " for the school" : ""}</p></li>}
        {pickedNotes.map((n) => <li key={n} className="flex gap-2 text-sm">
          <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-sm ring-1", n.startsWith("Working for") ? "bg-violet-100 ring-violet-500" : "bg-rose-100 ring-rose-400")} />
          <p className="font-medium">{n}</p></li>)}
      </ul>}
      {list.length ? <ul className="space-y-2">{list.map(({ i }) => <li key={i.key} className="flex gap-2 text-sm">
        <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", TONE[i.tone].dot)} />
        <div className="min-w-0"><p className="font-medium">{i.text}</p>
          <p className="text-xs text-on-surface-variant">{when(i)}{i.tag ? ` · ${i.tag}` : ""}</p></div>
      </li>)}</ul>
        : !picked ? <p className="text-sm text-on-surface-variant">Nothing this month.</p>
        : isWorkingDay(picked) && !pickedNotes.length ? <p className="text-sm text-on-surface-variant">Nothing on this day.</p> : null}
      {!picked && <div className="space-y-1 border-t border-outline-variant/60 pt-2 text-xs text-on-surface-variant">
        <p>{offs} weekly off day{offs === 1 ? "" : "s"} this month.</p>
        {differing.map(({ iso, n }) => <p key={iso} className={n.startsWith("Working for") ? "text-violet-800" : "text-rose-800"}>
          <button type="button" className="font-semibold hover:underline" onClick={() => setPicked(iso)}>{fmtDate(iso)}</button>: {n}</p>)}
      </div>}
    </aside>
  </div>;
}
