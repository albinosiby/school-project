"use client";
// Academic Calendar: the school year as Settings → Academic Calendar has it (the year's dates, terms, exams, holidays and
// working days), on one month calendar, with the events the office adds by hand (meetings, sports days, deadlines:
// `calendar_events`) shown on it too. The dates of the year are changed in Settings; events are added and edited here.
import { useSchoolClock } from "@/lib/useSchoolClock";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { Badge, Button, Card, LoadingSkeleton, Modal, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { isWeeklyOff, runningPeriods, schoolCalendarEntries, weeklyOffSummary } from "@/features/settings/academicStructure";
import { upcomingEntries, useSchoolYear, workingDaysBetween } from "@/features/settings/schoolYear";
import { YearCalendar } from "@/features/settings/YearCalendar";
import { useCalendarActivities } from "./activities";
import { AddEventPanel } from "./AddEventPanel";
import { DashHeader } from "./DashHeader";
import { catOf, errMsg, fmtDay, MON, parse, useEvents, type CalEvent } from "./data";
import { timeRange } from "./logic";

const ALL = "__all";
const SETTINGS = "/settings?section=calendar";
const span = (e: { start: string; end?: string }) => (e.end && e.end !== e.start ? `${fmtDate(e.start)} – ${fmtDate(e.end)}` : fmtDate(e.start));

const Fig = ({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) => (
  <div className="min-w-0"><p className="text-xs text-on-surface-variant">{label}</p><p className="mt-0.5 truncate font-semibold">{value}</p>{note && <p className="truncate text-xs text-outline">{note}</p>}</div>);

export function CalendarView() {
  const { date: TODAY } = useSchoolClock();
  const year = useSchoolYear();
  const { rows, ready: eventsReady, update, remove } = useEvents();
  const toast = useToast();
  const [view, setView] = useState(ALL);
  const [past, setPast] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<CalEvent | null>(null);
  const [openEv, setOpenEv] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);

  const { dates, hierarchies, schoolHolidays, schoolOff } = year;
  const shown = view === ALL ? hierarchies : hierarchies.filter((h) => h.id === view);
  const rules = view === ALL ? schoolOff : shown[0]?.weeklyOff ?? schoolOff;
  const activities = useCalendarActivities();
  const entries = useMemo(() => [...schoolCalendarEntries(shown, schoolHolidays), ...activities.entries].sort((a, b) => a.start.localeCompare(b.start)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, hierarchies, schoolHolidays, activities.entries]);

  const evOpen = rows.find((e) => e.id === openEv) ?? null;
  const closeEv = () => { setOpenEv(null); setConfirmDel(false); };
  const act = async (fn: () => Promise<unknown>, ok: string, close = false) => {
    setBusy(true);
    try { await fn(); toast(ok); if (close) closeEv(); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  };

  if (!year.ready || !eventsReady || !activities.ready) return <><DashHeader active="calendar" /><LoadingSkeleton variant="card" label="Loading the academic calendar…" className="min-h-64" /></>;

  // the year in figures
  const terms = runningPeriods(hierarchies, TODAY);
  const total = dates ? workingDaysBetween(dates.start, dates.end, schoolOff, schoolHolidays) : 0;
  const done = dates && TODAY >= dates.start ? workingDaysBetween(dates.start, TODAY < dates.end ? TODAY : dates.end, schoolOff, schoolHolidays) : 0;
  const ahead = upcomingEntries(year.entries, TODAY);
  const nextHoliday = ahead.find((e) => e.kind === "holiday"), nextExam = ahead.find((e) => e.kind === "exam");
  const nothingSet = !dates && year.entries.length === 0;

  const events = [...rows].filter((e) => e.start).sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = events.filter((e) => (e.end || e.start) >= TODAY), earlier = events.filter((e) => (e.end || e.start) < TODAY).reverse();
  const list = past ? earlier : upcoming;

  return (
    <>
      <DashHeader active="calendar" />

      <Card className="mb-6 p-5">
        <section aria-label="Academic year">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Academic year</h2>
            <Link href={SETTINGS} className="flex items-center gap-1.5 text-xs font-semibold text-secondary hover:underline"><Settings2 size={13} />Change the year&apos;s dates in Settings</Link>
          </div>
          {nothingSet ? <p className="mt-3 rounded-lg bg-warning-container/60 p-3 text-sm">The academic year has no dates yet, so the calendar is empty.{" "}
            <Link href="/settings?section=year" className="font-semibold text-secondary hover:underline">Set the academic year</Link>, then its terms, exams and holidays in{" "}
            <Link href={SETTINGS} className="font-semibold text-secondary hover:underline">Academic Calendar</Link>.</p>
            : <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-5">
              <Fig label="Year" value={dates ? `${fmtDate(dates.start)} – ${fmtDate(dates.end)}` : "Dates not set"} />
              <Fig label="Now" value={terms.length ? terms.join(", ") : dates && (TODAY < dates.start || TODAY > dates.end) ? "Outside the year" : "No term running"} />
              <Fig label="Working days" value={dates ? `${done} of ${total} done` : "—"} note={weeklyOffSummary(schoolOff)} />
              <Fig label="Next holiday" value={nextHoliday ? nextHoliday.label : "None set"} note={nextHoliday && `${span(nextHoliday)}${nextHoliday.tag && nextHoliday.tag !== "All grades" ? ` · ${nextHoliday.tag}` : ""}`} />
              <Fig label="Next exam" value={nextExam ? nextExam.label : "None set"} note={nextExam && `${span(nextExam)}${nextExam.tag ? ` · ${nextExam.tag}` : ""}`} />
            </div>}
        </section>
      </Card>

      <Card className="mb-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Calendar</h2>
          {hierarchies.length > 1 && <label className="flex items-center gap-2 text-sm text-on-surface-variant">Show
            <Select aria-label="Show the calendar of" value={view} onChange={(e) => setView(e.target.value)} className="!w-56">
              <option value={ALL}>Whole school</option>
              {hierarchies.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </Select></label>}
        </div>
        <YearCalendar key={view} entries={entries} year={dates} title={view === ALL ? "Whole school" : shown[0]?.name ?? "Calendar"}
          workingWeek={weeklyOffSummary(rules)} isWorkingDay={(iso) => !isWeeklyOff(iso, rules)}
          worksFor={(iso, e) => { const h = shown.find((x) => x.name === e.tag) ?? (view === ALL ? undefined : shown[0]); return !isWeeklyOff(iso, h?.weeklyOff ?? rules); }} />
      </Card>

      <Card className="p-5">
        <section aria-label="School events">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold">School events</h2><p className="text-xs text-outline">Events the office adds. Published events show on the calendar above, with the class meetings and live classes teachers schedule.</p></div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg bg-surface-container p-0.5 text-xs font-semibold" role="tablist" aria-label="Events to show">
                {([[false, `Upcoming (${upcoming.length})`], [true, `Earlier (${earlier.length})`]] as const).map(([v, label]) => <button key={label} role="tab" aria-selected={past === v} onClick={() => setPast(v)}
                  className={cn("cursor-pointer rounded-md px-3 py-1.5", past === v ? "bg-surface-container-lowest text-secondary shadow-card" : "text-on-surface-variant")}>{label}</button>)}</div>
              <Button size="sm" onClick={() => { setEditing(null); setAddOpen(true); }}><Plus size={14} />Add event</Button>
            </div>
          </div>
          {list.length === 0 ? <p className="mt-4 rounded-lg bg-surface-container-low p-4 text-sm text-outline">{past ? "No earlier events." : "No upcoming events. Use Add event for a meeting, a sports day or a deadline."}</p>
            : <ul className="mt-3 divide-y divide-outline-variant/40">{list.map((e) => { const d = parse(e.start); return (
              <li key={e.id}><button onClick={() => setOpenEv(e.id)} className="flex w-full cursor-pointer items-center gap-4 py-3 text-left hover:bg-surface-container-low">
                <span className={cn("grid w-12 shrink-0 place-items-center rounded py-1", catOf(e.category).chip)}><span className="text-[10px] font-bold">{MON[d.getMonth()]}</span><span className="text-lg font-bold leading-5">{String(d.getDate()).padStart(2, "0")}</span></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{e.title}</span>
                  <span className="block truncate text-xs text-outline">{[span(e), timeRange(e), e.venue, e.grades?.length ? `Grades ${e.grades.join(", ")}` : ""].filter(Boolean).join(" · ")}</span></span>
                {e.status === "draft" && <Badge>Draft</Badge>}</button></li>); })}</ul>}
        </section>
      </Card>

      <AddEventPanel open={addOpen} onClose={() => { setAddOpen(false); setEditing(null); }} event={editing} />
      <Modal open={!!evOpen} onClose={closeEv} title={evOpen?.title ?? ""} subtitle={evOpen ? catOf(evOpen.category).label : undefined}
        footer={evOpen && (confirmDel ? <><span className="mr-auto self-center text-sm text-error">Delete this event permanently?</span><Button variant="outline" onClick={() => setConfirmDel(false)}>Keep</Button>
          <Button variant="danger" disabled={busy} onClick={() => act(() => remove(evOpen.id), "Event deleted", true)}><Trash2 size={14} />Delete</Button></> : <><Button variant="ghost" className="!text-error" onClick={() => setConfirmDel(true)}><Trash2 size={14} />Delete</Button>
          <Button variant="outline" onClick={() => { setEditing(evOpen); setAddOpen(true); closeEv(); }}><Pencil size={14} />Edit</Button>
          {evOpen.status === "draft" && <Button disabled={busy} onClick={() => act(() => update(evOpen.id, { status: "published" }), "Event published to the calendar")}>Publish</Button>}
          <Button variant="outline" onClick={closeEv}>Close</Button></>)}>
        {evOpen && <dl className="space-y-3 text-sm">{[["Date", evOpen.start === evOpen.end ? fmtDay(evOpen.start) : `${fmtDay(evOpen.start)} – ${fmtDay(evOpen.end)}`], ["Time", timeRange(evOpen)], ["Venue", evOpen.venue || "—"],
          ["Grades", evOpen.grades?.length ? evOpen.grades.join(", ") : "All"], ["Status", evOpen.status === "draft" ? "Draft, not on the calendar yet" : "Published"], ["Notes", evOpen.desc || "—"]]
          .map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-on-surface-variant">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>}
      </Modal>
    </>
  );
}
