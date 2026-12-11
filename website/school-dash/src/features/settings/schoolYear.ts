// The school's academic year as the Academic Calendar (Settings) has it, for pages that only show it: the year's dates,
// every hierarchy's terms, exams and holidays, the whole-school holidays and the working days.
import { workingDay } from "@/features/ops/classActivity";
import {
  isWeeklyOff, readCalendar, readWeeklyOff, schoolCalendarEntries, spanEnd, useYearStructure, weeklyOffFromText, type AcademicHierarchy, type CalendarEntry, type Holiday, type WeeklyOff,
} from "./academicStructure";

export type SchoolYear = {
  ready: boolean; dates: { start: string; end: string } | null; hierarchies: AcademicHierarchy[]; schoolHolidays: Holiday[]; schoolOff: WeeklyOff;
  /** every term, exam and holiday of the school, in date order */
  entries: CalendarEntry[];
};

export function useSchoolYear(): SchoolYear {
  const year = useYearStructure();
  const { calendar, hierarchies } = year;
  const dates = calendar?.start && calendar.end ? { start: calendar.start, end: calendar.end } : null;
  const schoolHolidays = readCalendar({ holidays: calendar?.holidays }).holidays;
  // the school's working week (Settings → Regional), used until the weekly offs are saved in the Academic Calendar
  const week = (year.config.rows.find((r) => r.id === "regional") as { workingWeek?: string } | undefined)?.workingWeek?.trim() || "Mon – Sat";
  const schoolOff = readWeeklyOff(calendar?.weeklyOff) ?? weeklyOffFromText(week, workingDay);
  return { ready: year.ready, dates, hierarchies, schoolHolidays, schoolOff, entries: schoolCalendarEntries(hierarchies, schoolHolidays) };
}

const next = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
/** School working days from `from` to `to` (both counted): not a weekly off, not a whole-school holiday. */
export function workingDaysBetween(from: string, to: string, off: WeeklyOff, holidays: Holiday[]): number {
  let n = 0;
  for (let d = from, i = 0; d <= to && i < 800; d = next(d), i++) if (!isWeeklyOff(d, off) && !holidays.some((h) => h.start && d >= h.start && d <= spanEnd(h))) n++;
  return n;
}

/** What is still to come on `today`: exams, holidays and events not yet over, and terms that have not begun. */
export const upcomingEntries = (entries: CalendarEntry[], today: string) =>
  entries.filter((e) => (e.kind === "term" ? e.start >= today : spanEnd(e) >= today)).sort((a, b) => a.start.localeCompare(b.start));

/** The things on a day (a term only on its first and last day). */
export const entriesOn = (entries: CalendarEntry[], day: string) =>
  entries.filter((e) => (e.kind === "term" ? day === e.start || day === spanEnd(e) : day >= e.start && day <= spanEnd(e)));
