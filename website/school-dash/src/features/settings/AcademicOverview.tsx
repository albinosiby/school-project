"use client";
// Settings → Academic: the opening summary. One card per part of the academic setup, each showing where it stands
// today; a click opens that part.
import { Armchair, BookOpen, CalendarDays, ChevronRight, ClipboardList, Clock, ListOrdered } from "lucide-react";
import { Badge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { useCollection } from "@/lib/useCollection";
import { periodClass, type Period } from "@/features/ops/logic";
import type { AssessmentPlan } from "@/features/exams/assessmentPlan";
import { runningPeriods } from "./academicStructure";
import { missingRolls, rollsAuto, type RollSettings, type RollStudent } from "./rollNumbers";
import { roomSeatsByClass, type Room } from "./rooms";
import { upcomingEntries, useSchoolYear, workingDaysBetween } from "./schoolYear";

type ClassRow = { id: string; grade?: string; capacity?: number; deleted?: boolean };
type Band = { id: string; grade: string; min: number };
type Bell = { classes?: string; periods?: string };

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm"><dt className="text-on-surface-variant">{label}</dt><dd className="min-w-0 truncate text-right font-semibold">{value}</dd></div>;
}

function PartCard({ title, icon, ready, done, children, onOpen }: { title: string; icon: React.ReactNode; ready: boolean; done: boolean; children: React.ReactNode; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Open ${title}`}
      className="group flex cursor-pointer flex-col rounded-xl border border-outline-variant/60 bg-surface-container-lowest p-5 text-left transition-shadow hover:border-secondary/50 hover:shadow-md focus-visible:outline-2 focus-visible:outline-secondary">
      <span className="mb-3 flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-info-container text-secondary">{icon}</span>
        <span className="min-w-0 flex-1 text-[16px] font-semibold">{title}</span>
        {ready && <Badge tone={done ? "success" : "warning"}>{done ? "Set up" : "Needs setup"}</Badge>}
      </span>
      <dl className="flex-1 divide-y divide-outline-variant/40">{ready ? children : <p className="py-1.5 text-sm text-on-surface-variant">Loading…</p>}</dl>
      <span className="mt-3 flex items-center gap-1 text-sm font-semibold text-secondary">Open<ChevronRight size={16} className="transition-transform group-hover:translate-x-0.5" /></span>
    </button>
  );
}

export function AcademicOverview({ academicYear, today, bell, onOpen }: { academicYear: string; today: string; bell: Bell; onOpen: (section: string) => void }) {
  const year = useSchoolYear();
  const periods = useCollection<Period>("ops_periods");
  const classes = useCollection<ClassRow>("classes");
  const bands = useCollection<Band>("set_grading");
  const plans = useCollection<AssessmentPlan>("set_assessment_plans");
  const students = useCollection<RollStudent>("students");
  const rooms = useCollection<Partial<Room> & { id: string }>("set_rooms");
  const config = useCollection<RollSettings>("set_config");

  const running = today ? runningPeriods(year.hierarchies, today) : [];
  const coming = today ? upcomingEntries(year.entries, today) : [];
  const nextHoliday = coming.find((e) => e.kind === "holiday"), nextExam = coming.find((e) => e.kind === "exam");
  const total = year.dates ? workingDaysBetween(year.dates.start, year.dates.end, year.schoolOff, year.schoolHolidays) : 0;
  const upto = year.dates && today ? (today < year.dates.start ? "" : today > year.dates.end ? year.dates.end : today) : "";
  const done = year.dates && upto ? workingDaysBetween(year.dates.start, upto, year.schoolOff, year.schoolHolidays) : 0;
  const upcoming = (e?: { label: string; start: string }) => (e ? `${e.label} · ${fmtDate(e.start)}` : "None ahead");

  const liveClasses = classes.rows.filter((c) => !c.deleted);
  const timetabled = new Set(periods.rows.map(periodClass));
  const withTimetable = liveClasses.filter((c) => timetabled.has(c.id)).length;

  const sorted = [...bands.rows].sort((a, c) => c.min - a.min);
  const top = sorted[0], lowest = sorted.filter((g) => g.min > 0).at(-1);

  const grades = new Set(liveClasses.map((c) => String(c.grade ?? "")).filter(Boolean));
  const planned = new Set(plans.rows.filter((p) => (p.exams ?? []).length > 0).map((p) => String(p.grade)));
  const plannedGrades = [...grades].filter((g) => planned.has(g)).length;
  const examCount = plans.rows.reduce((n, p) => n + (p.exams ?? []).length, 0);

  const activeStudents = students.rows.filter((x) => !x.deleted && (!x.status || x.status === "Active"));
  const admissionSeats = liveClasses.reduce((n, c) => n + (Number(c.capacity) || 0), 0);
  const roomSeats = roomSeatsByClass(rooms.rows);
  const overRoom = liveClasses.filter((c) => { const seats = roomSeats.get(c.id)?.seats; return !!seats && (Number(c.capacity) || 0) > seats; }).length;
  const noRoll = missingRolls(students.rows, academicYear);

  return (
    <section aria-label="Academic overview" className="grid gap-4 md:grid-cols-2">
      <PartCard title="Year & Calendar" icon={<CalendarDays size={20} />} ready={year.ready} done={!!year.dates && year.hierarchies.length > 0} onOpen={() => onOpen("year")}>
        <Fact label="Academic year" value={academicYear ? `AY ${academicYear}` : "Not set"} />
        <Fact label="Dates" value={year.dates ? `${fmtDate(year.dates.start)} to ${fmtDate(year.dates.end)}` : "Not set"} />
        <Fact label="Now" value={running.length ? running.join(" / ") : year.dates ? "Between terms" : "—"} />
        <Fact label="Working days" value={year.dates ? `${done} of ${total} done` : "—"} />
        <Fact label="Next holiday" value={upcoming(nextHoliday)} />
        <Fact label="Next exam" value={upcoming(nextExam)} />
      </PartCard>
      <PartCard title="Timetable" icon={<Clock size={20} />} ready={periods.ready && classes.ready} done={liveClasses.length > 0 && withTimetable === liveClasses.length} onOpen={() => onOpen("timetable")}>
        <Fact label="School hours" value={bell.classes || "Not set"} />
        <Fact label="Periods a day" value={bell.periods || "Not set"} />
        <Fact label="Classes with a timetable" value={`${withTimetable} of ${liveClasses.length}`} />
        <Fact label="Periods scheduled" value={periods.rows.length} />
      </PartCard>
      <PartCard title="Grading" icon={<BookOpen size={20} />} ready={bands.ready} done={sorted.length > 0} onOpen={() => onOpen("grading")}>
        <Fact label="Grade bands" value={sorted.length || "None"} />
        <Fact label="Top grade" value={top ? `${top.grade} from ${top.min}%` : "—"} />
        <Fact label="Lowest grade above zero" value={lowest ? `${lowest.grade} from ${lowest.min}%` : "—"} />
      </PartCard>
      <PartCard title="Exams & Assignments" icon={<ClipboardList size={20} />} ready={plans.ready && classes.ready} done={grades.size > 0 && plannedGrades === grades.size} onOpen={() => onOpen("assessment")}>
        <Fact label="Grades with exams set up" value={`${plannedGrades} of ${grades.size}`} />
        <Fact label="Exams planned" value={examCount} />
      </PartCard>
      <PartCard title="Admission Seats" icon={<Armchair size={20} />} ready={classes.ready && students.ready && rooms.ready} done={admissionSeats > 0 && overRoom === 0} onOpen={() => onOpen("seats")}>
        <Fact label="Admission seats" value={admissionSeats || "Not set"} />
        <Fact label="Enrolled" value={activeStudents.length} />
        <Fact label="Sections above their classroom seats" value={overRoom} />
      </PartCard>
      <PartCard title="Roll Numbers" icon={<ListOrdered size={20} />} ready={students.ready && config.ready} done={noRoll === 0} onOpen={() => onOpen("rolls")}>
        <Fact label="Automatic numbering" value={rollsAuto(config.rows.find((row) => row.id === "rolls")) ? "On" : "Off"} />
        <Fact label="Students without a roll number" value={noRoll} />
      </PartCard>
    </section>
  );
}
