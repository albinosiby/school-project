"use client";
// Exams & Results → Exams tab. Every exam of the academic year (each academic hierarchy's sittings, dated in the
// academic calendar):
//   • the papers sat today, of every grade: subject, grade, time, room, invigilators, students and subject teachers;
//   • three figures: the exams of the year, how many are completed, how many have their results published;
//   • the next exam, with the papers of its next day (subject, classes, time);
//   • the exams still to come, with their calendar dates and whether a timetable is made;
//   • the full list of the year.
// Nothing is created here: the exams come from Settings, and a timetable is made on the Timetables tab.
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, CalendarPlus } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, LoadingSkeleton, Stat, type Tone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { compareGrades, type AcademicClass } from "@/lib/academicStreams";
import { useCollection } from "@/lib/useCollection";
import { toIso } from "@/features/dashboard/data";
import { spanEnd, useSchoolGrades, useYearStructure } from "@/features/settings/academicStructure";
import { yearExams, type YearExam } from "./examFromCalendar";
import { className } from "./examSetup";
import { labelToClassId, studentIdOf, subjectTeacherId } from "./logic";
import { endTime, startLabel, type Candidate, type Cycle, type Paper } from "./types";

type Teaching = { classId: string; subject: string; teacherId: string };
type DutyRow = { id: string; paperId: string; staffId: string; role?: string };
type StaffName = { id: string; name: string };

const CALENDAR = "/settings?section=calendar";
const gradeName = (g: string) => (/^\d+$/.test(g) ? `Grade ${g}` : g);
const timetableHref = (e: YearExam, grade: string) => `/exams/timetable?hierarchy=${encodeURIComponent(e.h.id)}&sitting=${encodeURIComponent(e.sitting.key)}&grade=${encodeURIComponent(grade)}`;
const dates = (e: YearExam) => (e.span ? `${fmtDate(e.span.start)}${spanEnd(e.span) !== e.span.start ? ` – ${fmtDate(spanEnd(e.span))}` : ""}` : "No dates in the academic calendar yet");
const away = (e: YearExam) => (e.state === "ongoing" ? "Going on now" : e.daysAway === 0 ? "Today" : e.daysAway === 1 ? "Tomorrow" : `In ${e.daysAway} days`);
/** Results of an exam are out once its cycle reaches the published (or closed) stage. */
export const resultsPublished = (c?: Cycle) => !!c && (c.stage === "published" || c.stage === "closed");
const timetable = (e: YearExam): { text: string; tone: Tone } =>
  !e.cycle ? { text: "No timetable yet", tone: "warning" } : e.cycle.status === "Draft" ? { text: "Timetable in draft", tone: "warning" } : { text: "Timetable published", tone: "success" };
const stateOf: Record<YearExam["state"], { text: string; tone: Tone }> = {
  over: { text: "Completed", tone: "neutral" }, ongoing: { text: "Going on", tone: "success" }, upcoming: { text: "Upcoming", tone: "info" }, undated: { text: "Not dated", tone: "warning" },
};

/** The papers of the exam's next day (today, else the first day still to come), by grade: "Grade LKG · LKG-A · English · 9:00 AM – 11:00 AM". */
function nextDayPapers(next: YearExam, papers: Paper[], classes: AcademicClass[], today: string) {
  const own = next.cycle ? papers.filter((p) => p.cycleId === next.cycle!.id && p.scheduleStatus !== "Cancelled" && p.scheduleStatus !== "Postponed" && !!p.date && p.date >= today) : [];
  const day = own.map((p) => p.date).sort()[0];
  if (!day) return null;
  const rows = own.filter((p) => p.date === day).sort((a, b) => compareGrades(a.grade, b.grade) || (a.start ?? "").localeCompare(b.start ?? "") || a.subject.localeCompare(b.subject)).map((p) => ({
    id: p.id, grade: p.grade, subject: p.subject, time: timeOf(p),
    divisions: (p.classIds ?? []).map((id) => classes.find((c) => c.id === id)).filter((c): c is AcademicClass => !!c).map(className).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).join(", "),
  }));
  return { day, rows };
}

const timeOf = (p: Paper) => (p.start ? `${startLabel(p.start)} – ${endTime(p.start, p.duration || 0)}` : "Time not set");
const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/**
 * The papers sat today, of every grade, in the order of the day. A paper of a timetable still in draft is left out:
 * nobody was told about it. Students are counted as on the Exam duties tab: the paper's own students, else its
 * divisions, else its whole grade.
 */
export function todayPapers(input: { today: string; cycles: Cycle[]; papers: Paper[]; classes: AcademicClass[]; candidates: Candidate[]; teaching: Teaching[]; duties: DutyRow[]; staff: StaffName[] }) {
  const { today, cycles, papers, classes, candidates, teaching, duties, staff } = input;
  const staffName = (id?: string) => (id ? staff.find((s) => s.id === id)?.name ?? "" : "");
  const live = new Set(cycles.filter((c) => c.status !== "Draft").map((c) => c.id));
  const classOf = (c: Candidate) => c.classId || labelToClassId(c.cls);
  return papers.filter((p) => p.date === today && live.has(p.cycleId) && p.scheduleStatus !== "Cancelled" && p.scheduleStatus !== "Postponed")
    .sort((a, b) => (a.start ?? "").localeCompare(b.start ?? "") || compareGrades(a.grade, b.grade) || a.subject.localeCompare(b.subject))
    .map((p) => {
      const sitting = p.classIds?.length ? classes.filter((c) => p.classIds!.includes(c.id)) : classes.filter((c) => c.grade === p.grade);
      const chief = staffName(p.invigilatorId) || (p.invigilatorId ? "" : p.invigilator ?? "");
      const others = duties.filter((d) => d.paperId === p.id && d.staffId !== p.invigilatorId).map((d) => staffName(d.staffId)).filter(Boolean);
      const teachers = sitting.map((c) => staffName(p.evaluatorIds?.[c.id] ?? subjectTeacherId(teaching, p.subject, c.id))).filter(Boolean);
      return {
        id: p.id, cycleId: p.cycleId, exam: cycles.find((c) => c.id === p.cycleId)?.title ?? "", subject: p.subject, grade: p.grade, time: timeOf(p),
        divisions: sitting.map(className).sort(byName).join(", "),
        // the home room of each division sitting the paper (a venue typed on the paper wins)
        rooms: p.venue?.trim() ? [p.venue.trim()] : [...sitting].sort((a, b) => byName(className(a), className(b))).map((c) => ({ c, room: String((c as { room?: string | number }).room ?? "").trim() })).filter((x) => x.room)
          .map((x) => `${sitting.length > 1 ? `${className(x.c)}: ` : ""}${/^\d+$/.test(x.room) ? `Room ${x.room}` : x.room}`),
        invigilators: [...new Set([chief, ...others].filter(Boolean))],
        students: p.studentIds ? candidates.filter((c) => p.studentIds!.includes(studentIdOf(c))).length : p.classIds?.length ? candidates.filter((c) => p.classIds!.includes(classOf(c))).length : candidates.filter((c) => c.grade === p.grade).length,
        teachers: [...new Set(teachers)].sort(byName),
      };
    });
}

export function ExamsOverview({ cycles, papers, candidates, teaching }: { cycles: Cycle[]; papers: Paper[]; candidates: Candidate[]; teaching: Teaching[] }) {
  const year = useYearStructure();
  const school = useSchoolGrades();
  const classes = useCollection<AcademicClass>("classes");
  const duties = useCollection<DutyRow>("exm_duties").rows;
  const staff = useCollection<StaffName>("staff").rows;
  const today = toIso(new Date());
  const sitToday = useMemo(() => todayPapers({ today, cycles, papers, classes: classes.rows, candidates, teaching, duties, staff }), [today, cycles, papers, classes.rows, candidates, teaching, duties, staff]);
  const [picked, setPicked] = useState("");
  const whole = useMemo(() => yearExams(year.hierarchies, cycles, today), [year.hierarchies, cycles, today]);
  // one grade at a time: the grades that follow a hierarchy, in the order of the school
  const grades = school.grades.filter((g) => year.hierarchies.some((h) => h.grades.includes(g)));
  const soonest = whole.find((e) => e.state === "ongoing" || e.state === "upcoming");
  const grade = grades.includes(picked) ? picked : grades.find((g) => soonest?.h.grades.includes(g)) ?? grades[0] ?? "";
  const all = whole.filter((e) => e.h.grades.includes(grade));
  const ready = year.ready && school.ready && classes.ready;
  const coming = all.filter((e) => e.state === "ongoing" || e.state === "upcoming");
  const next = coming[0];
  if (!ready) return <LoadingSkeleton variant="details" label="Loading the exams of the year…" />;
  if (!whole.length || !grade) return <Card><EmptyState title="No exams are planned for the year yet" hint="Set up the terms and exams of each set of grades in Settings → Academic Year, then date them in the Academic Calendar." /></Card>;
  const nextDay = next ? nextDayPapers(next, papers.filter((p) => p.grade === grade), classes.rows, today) : null;
  const dayWord = !nextDay ? "" : nextDay.day === today ? "Today" : nextDay.day === toIso(new Date(Date.parse(today + "T12:00:00") + 86_400_000)) ? "Tomorrow" : "Next exam day";
  const completed = all.filter((e) => e.state === "over").length, published = all.filter((e) => resultsPublished(e.cycle)).length;
  const toCome = all.filter((e) => e.state !== "over");
  // an exam that is over without a timetable gets no button: there is nothing left to schedule
  const action = (e: YearExam) => e.state === "over" && (!e.cycle || e.cycle.status === "Draft") ? null : !e.span
    ? <Link href={CALENDAR} aria-label={`Set the dates of ${e.sitting.name} of ${e.h.name}`}><Button size="sm" variant="outline"><CalendarPlus size={14} />Set dates</Button></Link>
    : <Link href={timetableHref(e, grade)} aria-label={`Timetable of ${e.sitting.name} of ${e.h.name}`}><Button size="sm" variant={e.cycle && e.cycle.status !== "Draft" ? "outline" : "primary"}><CalendarClock size={14} />{!e.cycle ? "Make timetable" : e.cycle.status === "Draft" ? "Continue timetable" : "Timetable"}</Button></Link>;

  return <div className="grid gap-5">
    <Card role="region" aria-label="Exams today" className="min-w-0 overflow-hidden">
      <CardHeader title={`Exams today · ${fmtDate(today)}`} subtitle={sitToday.length ? `${sitToday.length} paper${sitToday.length === 1 ? "" : "s"} across all grades.` : "No paper is sat today."} />
      {!!sitToday.length && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Subject</th><th className="p-3">Grade</th><th className="p-3">Time</th><th className="p-3">Room</th><th className="p-3">Invigilator</th><th className="p-3">Students</th><th className="p-3">Subject teacher</th></tr></thead>
        <tbody>{sitToday.map((r) => <tr key={r.id} className="border-t border-outline-variant/50 align-top">
          <td className="p-3"><Link href={`/exams/${r.cycleId}?grade=${encodeURIComponent(r.grade)}`} className="font-medium hover:underline">{r.subject}</Link>{r.exam && <span className="block text-xs text-on-surface-variant">{r.exam}</span>}</td>
          <td className="p-3">{gradeName(r.grade)}{r.divisions && <span className="block text-xs text-on-surface-variant">{r.divisions}</span>}</td>
          <td className="p-3 whitespace-nowrap">{r.time}</td>
          <td className="p-3">{r.rooms.length ? r.rooms.join(", ") : <span className="text-on-surface-variant">No room</span>}</td>
          <td className="p-3">{r.invigilators.length ? r.invigilators.join(", ") : <Badge tone="warning">Not assigned</Badge>}</td>
          <td className="p-3">{r.students}</td>
          <td className="p-3">{r.teachers.length ? r.teachers.join(", ") : <span className="text-on-surface-variant">Not assigned</span>}</td>
        </tr>)}</tbody></table></div>}
    </Card>
    <div role="group" aria-label="Grade" className="flex flex-wrap gap-2">{grades.map((g) => <button key={g} type="button" aria-pressed={g === grade} onClick={() => setPicked(g)}
      className={cn("rounded-full border px-3 py-1.5 text-sm font-medium transition-colors", g === grade ? "border-secondary bg-secondary text-white" : "border-outline-variant/60 bg-surface-container-lowest hover:border-secondary")}>{gradeName(g)}</button>)}</div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <section aria-label="Exams of the year in numbers" className="grid content-start gap-4 sm:grid-cols-3 xl:grid-cols-1">
        <Stat label="EXAMS THIS YEAR" value={all.length} sub={`${toCome.length} still to come`} subTone="info" />
        <Stat label="COMPLETED" value={<>{completed} <span className="text-sm font-normal text-on-surface-variant">of {all.length}</span></>} sub={coming.some((e) => e.state === "ongoing") ? `${coming.filter((e) => e.state === "ongoing").length} going on now` : undefined} subTone="success" />
        <Stat label="RESULTS PUBLISHED" value={<>{published} <span className="text-sm font-normal text-on-surface-variant">of {all.length}</span></>} sub={completed > published ? `${completed - published} completed without results` : undefined} subTone="warning" />
      </section>

      <Card role="region" aria-label="Next exam">
        {next ? <>
          <CardHeader title={<span className="flex flex-wrap items-center gap-2">Next exam · {next.sitting.name}<span className="font-normal text-on-surface-variant">· {gradeName(grade)}</span></span>}
            subtitle={`${next.sitting.termName} · ${dates(next)}`}
            actions={<div className="flex flex-wrap items-center gap-2"><Badge tone={next.state === "ongoing" ? "success" : "info"}>{away(next)}</Badge><Badge tone={timetable(next).tone}>{timetable(next).text}</Badge>{action(next)}</div>} />
          <div className="px-5 pb-5">
            {nextDay && <div role="group" aria-label="Papers of the next exam day" className="rounded-xl bg-info-container/50 p-3">
              <p className="mb-2 text-sm font-semibold">{dayWord} · {fmtDate(nextDay.day)} <span className="font-normal text-on-surface-variant">· {nextDay.rows.length} paper{nextDay.rows.length === 1 ? "" : "s"}</span></p>
              <ul className="grid gap-1.5 sm:grid-cols-2">{nextDay.rows.map((r) => <li key={r.id} className="rounded-lg bg-surface-container-lowest px-3 py-2 text-sm">
                <span className="font-semibold">{r.subject}</span> <span className="text-on-surface-variant">· Grade {r.grade}{r.divisions ? ` (${r.divisions})` : ""}</span>
                <span className="block text-xs text-on-surface-variant">{r.time}</span>
              </li>)}</ul>
            </div>}
            {!nextDay && next.span && <p className="rounded-xl border border-dashed border-outline-variant p-3 text-sm text-on-surface-variant">{next.cycle ? "No paper of this exam has a day still to come." : "The papers of each day show here once the timetable is made."}</p>}
          </div>
        </> : <EmptyState title="No exam is coming up" hint="Every dated exam of the year is over. Exams without dates are listed below." />}
      </Card>
    </div>

    <Card role="region" aria-label="Upcoming exams">
      <CardHeader title={`Upcoming exams · ${gradeName(grade)}`} subtitle="Every exam still to happen, with its dates from the academic calendar and whether its timetable is made." />
      {toCome.length ? <ul className="divide-y divide-outline-variant/50 border-t border-outline-variant/50">{toCome.map((e) => <li key={e.id} aria-label={`${e.sitting.name} of ${e.h.name}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="min-w-0">
          <p className="font-semibold">{e.sitting.name} <span className="font-normal text-on-surface-variant">· {gradeName(grade)}</span></p>
          <p className="text-sm text-on-surface-variant">{e.sitting.termName} · {dates(e)}{e.span ? ` · ${away(e)}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">{e.span ? <Badge tone={timetable(e).tone}>{timetable(e).text}</Badge> : <Badge tone="warning">Not dated</Badge>}{action(e)}</div>
      </li>)}</ul> : <p className="px-5 pb-5 text-sm text-on-surface-variant">No exam is left this year.</p>}
    </Card>

    <Card role="region" aria-label="All exams of the year" className="min-w-0 overflow-hidden">
      <CardHeader title={`All exams of the academic year · ${gradeName(grade)}`} subtitle="Every exam this grade sits, in the order of the year." />
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Exam</th><th className="p-3">Term</th><th className="p-3">Dates</th><th className="p-3">Status</th><th className="p-3">Timetable</th><th className="p-3">Results</th><th className="p-3" /></tr></thead>
        <tbody>{all.map((e) => <tr key={e.id} className="border-t border-outline-variant/50">
          <td className="p-3 font-medium">{e.sitting.name}</td>
          <td className="p-3">{e.sitting.termName}</td>
          <td className="p-3 whitespace-nowrap">{e.span ? dates(e) : "—"}</td>
          <td className="p-3"><Badge tone={stateOf[e.state].tone}>{stateOf[e.state].text}</Badge></td>
          <td className="p-3">{!e.span ? "—" : e.state === "over" && (!e.cycle || e.cycle.status === "Draft") ? <Badge tone="neutral">No timetable</Badge> : <Badge tone={timetable(e).tone}>{timetable(e).text}</Badge>}</td>
          <td className="p-3">{resultsPublished(e.cycle) ? <Badge tone="success">Published</Badge> : e.state === "over" ? <Badge tone="warning">Not published</Badge> : "—"}</td>
          <td className="p-3 text-right">{e.cycle && e.cycle.status !== "Draft" ? <Link href={`/exams/${e.cycle.id}?grade=${encodeURIComponent(grade)}`} aria-label={`Open ${e.sitting.name} of ${e.h.name}`}><Button size="sm" variant="outline">Open<ArrowRight size={14} /></Button></Link> : action(e)}</td>
        </tr>)}</tbody></table></div>
    </Card>
  </div>;
}
