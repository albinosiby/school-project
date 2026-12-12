"use client";
// Settings → Academic Calendar: the school's one academic calendar. It is made of
//   • the holidays of the whole school (every grade), kept with the year's dates in `set_config/academic_calendar`;
//   • each academic hierarchy's calendar (its terms or semesters, every exam, its own holidays), for its grades,
//     kept on the hierarchy (`set_academic_patterns/{id}.calendar`, see academicStructure.ts);
//   • the working days (weekly offs) of the school and of each hierarchy.
// It shows them together on one month calendar (for the whole school or one hierarchy), and below it "Set the dates"
// in four tabs: Terms & exams, Holidays (one list for all), Events (the school's calendar events), Working days.
import { useState } from "react";
import { CalendarClock, CalendarDays, CalendarRange, Download, PartyPopper, Trophy } from "lucide-react";
import { Button, LoadingSkeleton, Select, useToast } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { downloadBytes } from "@/features/exams/timetableFiles";
import { calendarDocument, calendarFilename, calendarPdf, type CalendarScope } from "./calendarPdf";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import {
  cleanCalendar, spanEnd, type AcademicHierarchy, gradeList, isWeeklyOff, readCalendar, readWeeklyOff, schoolCalendarEntries, useSchoolGrades, useYearStructure,
  weeklyOffFromText, weeklyOffSummary, weeklyOffText, type Holiday, type WeeklyOff,
} from "./academicStructure";
import { AcademicCalendarEditor, TermDatesCard } from "./AcademicCalendarEditor";
import { HolidaysManager, SCHOOL } from "./HolidaysManager";
import { EventsManager, listedEvents } from "./EventsManager";
import { YearCalendar } from "./YearCalendar";
import { useEvents } from "@/features/dashboard/data";
import { eventEntry } from "@/features/dashboard/activities";
import { WorkingDaysSettings } from "./WorkingDaysSettings";
import { workingDay } from "@/features/ops/classActivity";

const YEAR_LINK = "/settings?section=year";
const ALL = "__all";
type TabId = "terms" | "holidays" | "events" | "week";
const TABS: { id: TabId; label: string; icon: typeof CalendarDays }[] = [
  { id: "terms", label: "Terms & exams", icon: CalendarRange }, { id: "holidays", label: "Holidays", icon: PartyPopper }, { id: "events", label: "Events", icon: Trophy }, { id: "week", label: "Working days", icon: CalendarClock },
];

export function AcademicCalendarSettings() {
  const year = useYearStructure();
  const school = useSchoolGrades();
  const events = useEvents();
  const schoolDoc = useCollection<{ id: string; name?: string; city?: string; logoUrl?: string; affiliation?: string; academicYear?: string }>("school").rows.find((r) => r.id === "school");
  const toast = useToast();
  /** who the PDF is for: "" = what the calendar shows, "school", "h:<hierarchy id>" or "g:<grade>" */
  const [pdfFor, setPdfFor] = useState("");
  const [making, setMaking] = useState(false);
  /** the hierarchy whose calendar is being edited */
  const [editing, setEditing] = useState<string | null>(null);
  /** the combined calendar shows the whole school, or one hierarchy */
  const [view, setView] = useState(ALL);
  const [tab, setTab] = useState<TabId>("terms");
  if (!year.ready || !school.ready) return <LoadingSkeleton variant="form" label="Loading the academic calendar…" />;
  if (year.error) return <div role="alert"><p>Could not load the academic calendar.</p><Button variant="outline" onClick={year.reload}>Retry</Button></div>;

  const { calendar, hierarchies } = year;
  const dates = calendar?.start && calendar.end ? { start: calendar.start, end: calendar.end } : null;
  const schoolHolidays = readCalendar({ holidays: calendar?.holidays }).holidays;
  const saveHolidays = (scope: string, holidays: Holiday[]) => {
    const clean = cleanCalendar({ periods: {}, exams: {}, holidays }).holidays;
    if (scope === SCHOOL) return calendar ? year.config.update("academic_calendar", { holidays: clean }) : year.config.create({ id: "academic_calendar", holidays: clean });
    const h = hierarchies.find((x) => x.id === scope)!;
    return year.col.update(h.id, { calendar: cleanCalendar({ ...(h.calendar ?? { periods: {}, exams: {}, holidays: [] }), holidays: clean }) } as never);
  };
  // the school's working week (Settings → Regional), e.g. "Mon – Sat (2nd & 4th Saturday Off)"
  const week = (year.config.rows.find((r) => r.id === "regional") as { workingWeek?: string } | undefined)?.workingWeek?.trim() || "Mon – Sat";
  const shown = view === ALL ? hierarchies : hierarchies.filter((h) => h.id === view);
  // the school's events: all of them for the whole school, else those of every grade or of a grade of the hierarchy shown
  const yearEvents = listedEvents(events.rows);
  const shownEvents = view === ALL ? yearEvents : yearEvents.filter((e) => !e.grades?.length || e.grades.some((g) => shown[0]?.grades.includes(g)));
  const entries = [...schoolCalendarEntries(shown, schoolHolidays), ...shownEvents.map(eventEntry)].sort((a, b) => a.start.localeCompare(b.start));
  // weekly offs: the school's (saved here, else read from the Regional working week), and each hierarchy's own
  const savedOff = readWeeklyOff(calendar?.weeklyOff);
  const schoolOff = savedOff ?? weeklyOffFromText(week, workingDay);
  const rules = view === ALL ? schoolOff : shown[0]?.weeklyOff ?? schoolOff;
  const saveSchoolOff = async (off: WeeklyOff) => {
    await (calendar ? year.config.update("academic_calendar", { weeklyOff: off }) : year.config.create({ id: "academic_calendar", weeklyOff: off }));
    // keep the Regional "Working week" (read by attendance and the apps) in step
    const text = weeklyOffText(off);
    await (year.config.rows.some((r) => r.id === "regional") ? year.config.update("regional", { workingWeek: text } as never) : year.config.create({ id: "regional", workingWeek: text } as never));
  };
  const allHolidays = schoolHolidays.length + hierarchies.reduce((n, h) => n + (h.calendar?.holidays.length ?? 0), 0);
  const datedSets = hierarchies.filter((h) => h.calendar && (Object.keys(h.calendar.periods).length || Object.keys(h.calendar.exams).length)).length;
  const counts: Record<TabId, string> = { terms: `${datedSets} of ${hierarchies.length} dated`, holidays: String(allHolidays), events: String(yearEvents.length), week: `${7 - Object.values(schoolOff).filter((r) => r === "all").length} a week` };
  /** a weekly off of these grades, or a holiday of the school or of these grades */
  const offFor = (h: AcademicHierarchy) => {
    const holidays = [...schoolHolidays, ...(h.calendar?.holidays ?? [])];
    return (iso: string) => isWeeklyOff(iso, h.weeklyOff ?? schoolOff) || holidays.some((x) => x.start && iso >= x.start && iso <= spanEnd(x));
  };
  /** in the whole-school view: the sets of grades whose own working days differ from the school's on a date */
  //  (not on a holiday of theirs: then those grades are off whatever their week, and the holiday's bar says so)
  const onHoliday = (iso: string, list: Holiday[]) => list.some((x) => x.start && iso >= x.start && iso <= spanEnd(x));
  const differs = (iso: string) => {
    if (view !== ALL || onHoliday(iso, schoolHolidays)) return [];
    const sch = isWeeklyOff(iso, schoolOff);
    const names = hierarchies.filter((h) => h.weeklyOff && isWeeklyOff(iso, h.weeklyOff) !== sch && !onHoliday(iso, h.calendar?.holidays ?? [])).map((h) => h.name);
    if (!names.length) return [];
    const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
    return [`${sch ? "Working" : "Off"} for ${who}`];
  };

  const pdfChoice = pdfFor || (view === ALL ? "school" : `h:${view}`);
  const downloadPdf = async () => {
    const scope: CalendarScope = pdfChoice.startsWith("h:") ? { kind: "hierarchy", id: pdfChoice.slice(2) } : pdfChoice.startsWith("g:") ? { kind: "grade", grade: pdfChoice.slice(2) } : { kind: "school" };
    const profile = year.config.rows.find((r) => r.id === "profile") as { name?: string; address?: string; affiliation?: string } | undefined;
    const meta = year.config.rows.find((r) => r.id === "meta") as { academicYear?: string } | undefined;
    const label = meta?.academicYear || schoolDoc?.academicYear || (dates ? `${dates.start.slice(0, 4)}-${dates.end.slice(2, 4)}` : "");
    const affiliation = profile?.affiliation || schoolDoc?.affiliation;
    const doc = calendarDocument({ scope, hierarchies, schoolHolidays, events: yearEvents, allGrades: school.grades });
    setMaking(true);
    try {
      const bytes = await calendarPdf({
        school: { name: schoolDoc?.name || profile?.name, logoUrl: schoolDoc?.logoUrl,
          details: [profile?.address || schoolDoc?.city || "", affiliation ? `Affiliation No. ${affiliation}` : ""].filter(Boolean) },
        year: label, yearDates: dates, doc, exported: new Date(),
      });
      downloadBytes(calendarFilename(label, doc.scope), bytes, "application/pdf");
      toast(`Academic calendar downloaded: ${doc.scope}`);
    } catch (cause) { toast("Could not make the PDF: " + (cause instanceof Error ? cause.message : "Unknown error"), "error"); } finally { setMaking(false); }
  };

  return <div className="space-y-6">
    <section aria-label="Academic calendar of the school" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          {dates ? <>Academic year <b>{fmtDate(dates.start)} – {fmtDate(dates.end)}</b> · </> : <>The academic year has no dates yet · </>}
          <a href={YEAR_LINK} className="font-semibold text-secondary hover:underline">{dates ? "Change" : "Set them"}</a>
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {hierarchies.length > 0 && <label className="flex items-center gap-2 text-sm text-on-surface-variant">Show
            <Select aria-label="Show the calendar of" value={view} onChange={(e) => setView(e.target.value)} className="w-56">
              <option value={ALL}>Whole school</option>
              {hierarchies.map((h) => <option key={h.id} value={h.id}>{h.name} ({gradeList(h.grades, school.grades)})</option>)}
            </Select></label>}
          <div role="group" aria-label="Download the calendar" className="flex items-center gap-2 text-sm text-on-surface-variant">PDF for
            <Select aria-label="PDF for" value={pdfChoice} onChange={(e) => setPdfFor(e.target.value)} className="w-48">
              <option value="school">Whole school</option>
              {hierarchies.length > 0 && <optgroup label="Grade groups">{hierarchies.map((h) => <option key={h.id} value={`h:${h.id}`}>{h.name} ({gradeList(h.grades, school.grades)})</option>)}</optgroup>}
              {school.grades.length > 0 && <optgroup label="One grade">{school.grades.map((g) => <option key={g} value={`g:${g}`}>Grade {g}</option>)}</optgroup>}
            </Select>
            <Button size="sm" variant="outline" disabled={making} onClick={downloadPdf}><Download size={14} />{making ? "Making…" : "Download PDF"}</Button>
          </div>
        </div>
      </div>
      <YearCalendar key={view} entries={entries} year={dates} title={view === ALL ? "Whole school" : shown[0]?.name ?? "Calendar"}
        workingWeek={weeklyOffSummary(rules)} isWorkingDay={(iso) => !isWeeklyOff(iso, rules)} notes={differs}
        worksFor={(iso, e) => { const h = shown.find((x) => x.name === e.tag) ?? (view === ALL ? undefined : shown[0]); return !isWeeklyOff(iso, h?.weeklyOff ?? rules); }}
        onEditWeek={() => { setTab("week"); document.getElementById("set-dates")?.scrollIntoView?.({ behavior: "smooth" }); }} />
    </section>

    <section id="set-dates" aria-label="Set the dates" className="overflow-hidden rounded-xl border border-outline-variant/60">
      <header className="border-b border-outline-variant/60 p-4">
        <h3 className="flex items-center gap-2 font-semibold"><CalendarDays size={16} className="text-secondary" />Set the dates</h3>
        <p className="text-sm text-on-surface-variant">What you set here shows on the calendar above.</p>
        <div role="tablist" aria-label="Dates to set" className="mt-3 flex flex-wrap gap-1 rounded-xl bg-surface-container-low p-1">
          {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn("flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm", tab === t.id ? "bg-surface font-semibold text-secondary shadow-card" : "text-on-surface-variant hover:text-on-surface")}>
            <t.icon size={15} />{t.label}<span className="rounded-full bg-surface-container px-2 text-xs font-medium text-on-surface-variant">{counts[t.id]}</span></button>)}
        </div>
      </header>
      <div className="p-4" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
        {tab === "terms" && (hierarchies.length ? <div className="space-y-3">{hierarchies.map((h) => editing === h.id
          ? <AcademicCalendarEditor key={h.id} isOff={offFor(h)} h={h} grades={gradeList(h.grades, school.grades)} year={dates} col={year.col} onClose={() => setEditing(null)} />
          : <TermDatesCard key={h.id} h={h} grades={gradeList(h.grades, school.grades)} disabled={!!editing} onEdit={() => setEditing(h.id)} />)}</div>
          : <p className="rounded-xl border border-dashed border-outline-variant p-8 text-center text-sm text-on-surface-variant">
            No academic hierarchies yet. <a href={YEAR_LINK} className="font-semibold text-secondary hover:underline">Add one in Academic Year</a>; its terms and exams can then be dated here.</p>)}
        {tab === "holidays" && <HolidaysManager school={schoolHolidays} hierarchies={hierarchies} grades={(h) => gradeList(h.grades, school.grades)} year={dates} onSave={saveHolidays} />}
        {tab === "events" && <EventsManager events={events} hierarchies={hierarchies} grades={(h) => gradeList(h.grades, school.grades)} year={dates} />}
        {tab === "week" && <WorkingDaysSettings key={JSON.stringify(schoolOff)} school={schoolOff} fromText={!savedOff} hierarchies={hierarchies} grades={(h) => gradeList(h.grades, school.grades)}
          onSaveSchool={saveSchoolOff} onSaveHierarchy={(h, off) => year.col.update(h.id, { weeklyOff: off } as never)} />}
      </div>
    </section>
  </div>;
}
