"use client";
// Exams & Results → an exam's timetable (`/exams/timetable?hierarchy=…&sitting=…`). The exam itself is already set up
// in Settings: its name and term (Academic Year), its dates (Academic Calendar), its classes, subjects, marks and
// marking schemes (Exams & Assignments). Nothing of that is asked again. Here the school only
// sets the timing of the papers (one default for all, or paper by paper) and the day each paper is sat (a first
// layout puts one paper a day on the working days), and publishes. The exam cycle (`exm_cycles`, with `hierarchyId` + `sittingKey`) and its papers are written on the
// first save. Once published, parents and teachers see the timetable, and each exam-day morning parents get a
// reminder with the subject and time (functions/examDayReminders.js). After publishing, a paper (or every paper of a
// day) is moved with Reschedule, to any date and time, also outside the exam's dates: a history is kept and families
// and teachers are told. `&grade=…` shows the timetable of that grade only. The timetable downloads as PDF or Excel.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarClock, CalendarDays, Clock, FileSpreadsheet, FileText, ListChecks, Send, Wand2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Input, LoadingSkeleton, Modal, PageHeader, Select, Textarea, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { compareGrades, type AcademicClass } from "@/lib/academicStreams";
import { useSchoolSubjects } from "@/lib/schoolSubjects";
import { useCollection } from "@/lib/useCollection";
import { teachingStaff, type StaffRef } from "@/features/ops/shared";
import { workingDay } from "@/features/ops/classActivity";
import { hierarchySittings, readCalendar, readWeeklyOff, useYearStructure, weeklyOffFromText } from "@/features/settings/academicStructure";
import type { AssessmentPlan } from "./assessmentPlan";
import type { SubjectScheme } from "./assessmentScheme";
import { offDayOf, setupFromSitting, spreadPapers, workingDates } from "./examFromCalendar";
import { classKey, className, initialSetup, setupErrors, type Assessment, type ExamSetup } from "./examSetup";
import { paperEnd, type StudentRow } from "./logic";
import { examAction } from "./examService";
import { saveExamSetup } from "./saveExamSetup";
import { downloadBytes, instructionLines, timetableFilename, timetablePdf, timetableXlsx, type TimetableFile } from "./timetableFiles";
import type { Candidate, Cycle, Paper } from "./types";

type Assignment = { id: string; classId: string; subject: string; teacherId: string };
const dayText = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const gradeName = (g: string) => (/^\d+$/.test(g) ? `Grade ${g}` : g);
/**
 * `set_config/exam_instructions`: the instructions for the students printed on the timetable PDF. `default` is used by
 * every timetable; `exams` holds the text of a timetable that has its own, by `{hierarchyId}|{sittingKey}`.
 */
type InstructionsDoc = { id: string; default?: string; exams?: Record<string, string> };
type SchoolProfile = { id: string; academicYear?: string; name?: string; city?: string; logoUrl?: string };
const time12 = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h! < 12 ? "AM" : "PM"}`; };

export function ExamTimetablePage() {
  const query = useSearchParams();
  const year = useYearStructure();
  const cycles = useCollection<Cycle>("exm_cycles");
  const papers = useCollection<Paper>("exm_papers");
  const classes = useCollection<AcademicClass>("classes");
  const students = useCollection<StudentRow>("students");
  const candidates = useCollection<Candidate>("exm_candidates");
  const staff = useCollection<StaffRef>("staff");
  const assignments = useCollection<Assignment>("assignments");
  const school = useCollection<SchoolProfile>("school");
  const schemes = useCollection<SubjectScheme>("set_subject_schemes");
  const plans = useCollection<Partial<AssessmentPlan> & { id: string }>("set_assessment_plans");
  const catalog = useSchoolSubjects();
  if (!year.ready || !catalog.ready || ![cycles, papers, classes, students, candidates, staff, assignments, school, schemes, plans].every((c) => c.ready))
    return <LoadingSkeleton variant="form" label="Loading the exam timetable…" />;
  const h = year.hierarchies.find((x) => x.id === query?.get("hierarchy"));
  const sitting = h && hierarchySittings(h).find((k) => k.key === query?.get("sitting"));
  if (!h || !sitting) return <p>This exam is not in the academic year. <Link href="/exams" className="font-semibold text-secondary hover:underline">Back to exams</Link></p>;
  const span = h.calendar?.exams[sitting.key]?.start ? h.calendar.exams[sitting.key]! : null;
  if (!span) return <Card className="p-5"><p className="font-semibold">{sitting.name} of {h.name} has no dates yet</p>
    <p className="mt-1 text-sm text-on-surface-variant">Set its first and last day in the <Link href="/settings?section=calendar" className="font-semibold text-secondary hover:underline">Academic Calendar</Link>, then make its timetable here.</p></Card>;

  const regional = year.config.rows.find((r) => r.id === "regional") as { workingWeek?: string; timezone?: string } | undefined;
  const isOff = offDayOf(h, readWeeklyOff(year.calendar?.weeklyOff) ?? weeklyOffFromText(regional?.workingWeek?.trim() || "Mon – Sat", workingDay), readCalendar({ holidays: year.calendar?.holidays }).holidays);
  const cycle = cycles.rows.find((c) => c.hierarchyId === h.id && c.sittingKey === sitting.key);
  const own = papers.rows.filter((p) => p.cycleId === cycle?.id);
  const profile = school.rows.find((row) => row.id === "school");
  const onlyGrade = query?.get("grade") && h.grades.includes(query.get("grade")!) ? query.get("grade")! : "";
  const base = { ...initialSetup(cycle, own, classes.rows, profile?.academicYear ?? ""), timeZone: cycle?.publicationTimezone ?? regional?.timezone ?? "Asia/Kolkata" };
  const start: ExamSetup = cycle ? base : setupFromSitting(base, { h, sitting, classes: classes.rows, schemes: schemes.rows, plans: plans.rows, assignments: assignments.rows, isOff,
    catalog: catalog.subjects.filter((s) => s.active).map((s) => s.name) });
  // a published timetable is re-read whenever a paper is rescheduled
  const revision = cycle && cycle.status !== "Draft" ? own.map((p) => `${p.id}.${p.scheduleRevision ?? 0}`).sort().join(",") : "";
  return <TimetableEditor key={cycle ? `${cycle.id}:${cycle.setupVersion ?? 0}:${cycle.status}:${revision}` : "new"} title={`${sitting.name} · ${onlyGrade ? gradeName(onlyGrade) : h.name}`} termName={sitting.termName} start={start} cycle={cycle}
    examName={sitting.name} setName={h.name} examKey={`${h.id}|${sitting.key}`} onlyGrade={onlyGrade} school={profile}
    days={workingDates({ start: start.start || span.start, end: start.end || span.end || span.start }, isOff)} isOff={isOff}
    data={{ papers: papers.rows, classes: classes.rows, students: students.rows, candidates: candidates.rows, staff: teachingStaff(staff.rows), assignments: assignments.rows }} />;
}

function TimetableEditor({ title, termName, start, cycle, days, isOff, data, examName, setName, examKey, onlyGrade, school }: {
  title: string; termName: string; start: ExamSetup; cycle?: Cycle; days: string[]; isOff: (iso: string) => boolean;
  examName: string; setName: string; examKey: string; onlyGrade: string; school?: SchoolProfile;
  data: { papers: Paper[]; classes: AcademicClass[]; students: StudentRow[]; candidates: Candidate[]; staff: StaffRef[]; assignments: Assignment[] };
}) {
  const toast = useToast();
  const router = useRouter();
  const id = useRef(cycle?.id);
  const [setup, setSetup] = useState(start);
  const [time, setTime] = useState(start.assessments[0]?.start || "09:00");
  const [minutes, setMinutes] = useState(Math.round((start.assessments[0]?.duration || 2) * 60));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState<Assessment[] | null>(null);
  const [making, setMaking] = useState("");
  const config = useCollection<InstructionsDoc>("set_config");
  const notes = config.rows.find((row) => row.id === "exam_instructions");
  const ownNotes = notes?.exams?.[examKey];
  const savedNotes = ownNotes ?? notes?.default ?? "";
  // what is typed, until it is saved (null = showing what is saved)
  const [typed, setTyped] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const noteText = typed ?? savedNotes;
  /** Saves the instructions: for this timetable only, for every timetable (which drops each timetable's own text), or back to the school's. */
  const saveNotes = async (scope: "own" | "all" | "reset") => {
    setSavingNotes(true);
    try {
      const text = instructionLines(noteText).join("\n");
      const exams = { ...(notes?.exams ?? {}) };
      if (scope === "own") exams[examKey] = text; else delete exams[examKey];
      await config.create({ id: "exam_instructions", default: scope === "all" ? text : notes?.default ?? "", exams: scope === "all" ? {} : exams });
      setTyped(null);
      toast(scope === "all" ? "Instructions saved for every timetable" : scope === "own" ? "Instructions saved for this timetable" : "This timetable uses the school's instructions again");
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Could not save the instructions", "error"); } finally { setSavingNotes(false); }
  };
  const published = !!cycle && cycle.status !== "Draft";
  const classOf = (cid: string) => data.classes.find((c) => c.id === cid);
  const divisions = setup.classIds.map(classOf).filter((c): c is AcademicClass => !!c).sort((a, b) => compareGrades(a.grade, b.grade) || className(a).localeCompare(className(b)));
  const groups = useMemo(() => [...new Set(setup.assessments.map((a) => a.groupKey))].map((key) => {
    const rows = setup.assessments.filter((a) => a.groupKey === key);
    const of = divisions.filter((c) => classKey(c) === key);
    return { key, rows, title: of.length ? `Grade ${of[0]!.grade}${of[0]!.stream ? ` · ${of[0]!.stream}` : ""}` : `Grade ${rows[0]!.grade}`, divisions: of };
  }).sort((a, b) => compareGrades(a.rows[0]!.grade, b.rows[0]!.grade) || a.key.localeCompare(b.key)), [setup.assessments, divisions]);
  const update = (key: string, patch: Partial<Assessment>) => { setSetup((old) => ({ ...old, assessments: old.assessments.map((a) => (a.key === key ? { ...a, ...patch } : a)) })); setErrors({}); };
  const applyTiming = () => { setSetup((old) => ({ ...old, assessments: old.assessments.map((a) => ({ ...a, start: time, duration: minutes / 60 })) })); setErrors({}); toast("Timing applied to every paper"); };
  const arrange = () => { setSetup((old) => ({ ...old, assessments: spreadPapers(old.assessments.map((a) => ({ ...a, date: "" })), { start: old.start, end: old.end }, isOff) })); setErrors({}); };

  const save = async (mode: "draft" | "publish") => {
    const next = setup;
    const found = mode === "publish" ? setupErrors(next, data.classes, data.papers.filter((p) => p.cycleId !== cycle?.id && p.setupPlanned !== false)) : {};
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      id.current ??= "cyc_" + crypto.randomUUID();
      await saveExamSetup(next, mode, { id: id.current, cycle, ...data });
      toast(mode === "publish" ? "Timetable published: parents and teachers can see it" : "Timetable saved as a draft");
      if (mode === "publish") router.push(`/exams/${id.current}`);
    } catch (cause) { setErrors({ save: cause instanceof Error ? cause.message : "Could not save the timetable" }); } finally { setBusy(false); }
  };
  // with `&grade=…` only that grade is shown; saving and publishing still cover every grade of the set
  const shownGroups = onlyGrade ? groups.filter((g) => g.rows[0]!.grade === onlyGrade) : groups;
  const shown = onlyGrade ? setup.assessments.filter((a) => a.grade === onlyGrade) : setup.assessments;
  const shownDivisions = onlyGrade ? divisions.filter((c) => c.grade === onlyGrade) : divisions;
  const papersCount = shown.length;
  const undated = shown.filter((a) => !a.date).length;
  const byDay = [...new Set(shown.map((a) => a.date).filter(Boolean))].sort();
  const sorted = (rows: Assessment[]) => [...rows].sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.start.localeCompare(b.start));
  const download = async (kind: "pdf" | "xlsx") => {
    const file: TimetableFile = { school: { name: school?.name, city: school?.city, logoUrl: school?.logoUrl }, exam: examName, term: termName, year: setup.academicYear ?? school?.academicYear ?? "", generated: new Date(), instructions: instructionLines(noteText),
      sheets: shownGroups.map((g) => ({ title: g.title, divisions: "",
        rows: sorted(g.rows).map((a) => ({ date: a.date, subject: a.subject, start: a.start ? time12(a.start) : "", end: a.start && a.duration > 0 ? time12(paperEnd(a)) : "", marks: a.mode === "grade" ? "Grade only" : `${a.theory + a.practical + a.internal} marks` })) })) };
    setMaking(kind);
    try {
      if (kind === "pdf") downloadBytes(timetableFilename(file, "pdf"), await timetablePdf(file), "application/pdf");
      else downloadBytes(timetableFilename(file, "xlsx"), timetableXlsx(file), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Could not make the file", "error"); } finally { setMaking(""); }
  };
  const general = Object.entries(errors).filter(([key]) => !setup.assessments.some((a) => a.key === key)).map(([, text]) => text);

  return <div className="space-y-5 pb-8">
    <PageHeader title={title} subtitle={`${termName} · ${fmtDate(setup.start)}${setup.end !== setup.start ? ` – ${fmtDate(setup.end)}` : ""} · ${days.length} working day${days.length === 1 ? "" : "s"}`}
      actions={<><Badge tone={published ? "success" : cycle ? "warning" : "info"}>{published ? "Timetable published" : cycle ? "Draft" : "Not made yet"}</Badge>
        <Link href="/exams"><Button variant="outline"><ArrowLeft size={16} />Exams</Button></Link></>} />

    <section aria-label="Exam summary" className="grid gap-3 sm:grid-cols-3">
      {[["Classes", `${shownDivisions.length} division${shownDivisions.length === 1 ? "" : "s"}`, shownDivisions.map(className).join(", ") || "No classes"],
        ["Papers", `${papersCount} paper${papersCount === 1 ? "" : "s"}`, undated ? `${undated} without a day` : "Every paper has a day"],
        ["Exam days", `${byDay.length} day${byDay.length === 1 ? "" : "s"}`, byDay.length ? `${dayText(byDay[0]!)} – ${dayText(byDay[byDay.length - 1]!)}` : "No paper has a day yet"]].map(([label, value, sub]) =>
        <Card key={label} className="p-4"><p className="text-xs text-on-surface-variant">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p><p className="truncate text-sm text-on-surface-variant" title={sub}>{sub}</p></Card>)}
    </section>
    <p className="text-sm text-on-surface-variant">The classes, subjects, marks and marking schemes of this exam come from Settings (<Link href="/settings?section=assessment" className="font-semibold text-secondary hover:underline">Exams &amp; Assignments</Link>) and its dates from the <Link href="/settings?section=calendar" className="font-semibold text-secondary hover:underline">Academic Calendar</Link>. Here you only set the timings and the day of each paper.</p>

    {!published && <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Clock size={16} className="text-secondary" />Timing</span>} subtitle="When the papers start and how long they last. Apply it to every paper, then change any one below." />
      <div className="flex flex-wrap items-end gap-3 px-5 pb-5">
        <label className="text-xs font-semibold text-on-surface-variant">Papers start at<Input aria-label="Papers start at" type="time" className="mt-1 w-36" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className="text-xs font-semibold text-on-surface-variant">Duration (minutes)<Input aria-label="Duration in minutes" type="number" min={15} max={360} step={15} className="mt-1 w-32" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
        <p className="pb-2 text-sm text-on-surface-variant">Ends {time12(paperEnd({ start: time, duration: minutes / 60 }))}</p>
        <Button variant="outline" disabled={!time || !(minutes > 0)} onClick={applyTiming}>Apply to every paper</Button>
      </div>
    </Card>}

    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><CalendarClock size={16} className="text-secondary" />Timetable</span>} subtitle={published ? "The day and time of each paper. Reschedule moves a paper to any other date or time; families and teachers are told." : "The day and time of each paper. Days off (weekly offs and holidays) are not offered."}
        actions={<div className="flex flex-wrap items-center gap-2">
          {!published && <Button size="sm" variant="outline" onClick={arrange}><Wand2 size={14} />Lay out one paper a day</Button>}
          <Button size="sm" variant="outline" disabled={!papersCount || !!making} onClick={() => download("pdf")}><FileText size={14} />{making === "pdf" ? "Making…" : "Download PDF"}</Button>
          <Button size="sm" variant="outline" disabled={!papersCount || !!making} onClick={() => download("xlsx")}><FileSpreadsheet size={14} />Download Excel</Button>
        </div>} />
      <div className="space-y-5 px-5 pb-5">
        {shownGroups.map((g) => <section key={g.key} aria-label={`${g.title} timetable`} className="overflow-hidden rounded-xl border border-outline-variant/60">
          <header className="flex flex-wrap items-center justify-between gap-2 bg-surface-container-low px-3 py-2">
            <p className="font-semibold">{g.title}</p><p className="text-sm text-on-surface-variant">{g.divisions.map(className).join(", ")}</p></header>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="px-3 py-2">Subject</th><th className="px-3 py-2">Day</th><th className="px-3 py-2">Starts</th><th className="px-3 py-2">Minutes</th><th className="px-3 py-2">Ends</th>{published && <th className="px-3 py-2" />}</tr></thead>
            <tbody>{sorted(g.rows).map((a) => <tr key={a.key} className="border-t border-outline-variant/50 align-top">
              <td className="px-3 py-2 font-medium">{a.subject}<span className="block text-xs font-normal text-on-surface-variant">{a.mode === "grade" ? "Grade only" : `Out of ${a.theory + a.practical + a.internal}`}</span>
                {errors[a.key] && <span role="alert" className="block text-xs text-error">{errors[a.key]}</span>}</td>
              {published ? <>
                <td className="px-3 py-2 whitespace-nowrap">{a.date ? <>{dayText(a.date)}{isOff(a.date) && <span className="block text-xs text-on-surface-variant">Day off</span>}</> : <Badge tone="warning">No day</Badge>}</td>
                <td className="px-3 py-2 whitespace-nowrap">{a.start ? time12(a.start) : "—"}</td>
                <td className="px-3 py-2">{Math.round(a.duration * 60)}</td>
              </> : <>
              <td className="px-3 py-2"><Select aria-label={`Day of ${a.subject}, ${g.title}`} className="w-44" value={a.date} onChange={(e) => update(a.key, { date: e.target.value })}>
                <option value="">Choose a day</option>
                {a.date && !days.includes(a.date) && <option value={a.date}>{dayText(a.date)} (day off)</option>}
                {days.map((d) => <option key={d} value={d}>{dayText(d)}</option>)}
              </Select></td>
              <td className="px-3 py-2"><Input aria-label={`Start time of ${a.subject}, ${g.title}`} type="time" className="w-32" value={a.start} onChange={(e) => update(a.key, { start: e.target.value })} /></td>
              <td className="px-3 py-2"><Input aria-label={`Minutes of ${a.subject}, ${g.title}`} type="number" min={15} max={360} step={15} className="w-24" value={Math.round(a.duration * 60)} onChange={(e) => update(a.key, { duration: Number(e.target.value) / 60 })} /></td>
              </>}
              <td className="px-3 py-2 whitespace-nowrap text-on-surface-variant">{a.start && a.duration > 0 ? time12(paperEnd(a)) : "—"}</td>
              {published && <td className="px-3 py-2 text-right">{a.id && <Button size="sm" variant="outline" aria-label={`Reschedule ${a.subject}, ${g.title}`} onClick={() => setMoving([a])}><CalendarClock size={14} />Reschedule</Button>}</td>}
            </tr>)}</tbody>
          </table></div>
        </section>)}
        {!shownGroups.length && <p className="rounded-xl border border-dashed border-outline-variant p-6 text-center text-sm text-on-surface-variant">No grade of this set sits this exam. Change that in <Link href="/settings?section=assessment" className="font-semibold text-secondary hover:underline">Exams &amp; Assignments</Link>.</p>}
      </div>
    </Card>

    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><CalendarDays size={16} className="text-secondary" />Day by day</span>} subtitle="The timetable as families and teachers will see it: subject and time." />
      <div aria-label="Day by day" role="region" className="space-y-3 px-5 pb-5">
        {byDay.map((d) => <div key={d} className="grid gap-2 rounded-xl border border-outline-variant/60 p-3 sm:grid-cols-[8rem_1fr]">
          <div><p className="font-semibold">{dayText(d)}</p>
            {published && shown.some((a) => a.date === d && a.id) && <button type="button" className="mt-1 text-xs font-semibold text-secondary hover:underline" aria-label={`Move every paper of ${dayText(d)}`} onClick={() => setMoving(shown.filter((a) => a.date === d && a.id))}>Move the day</button>}</div>
          <ul className="space-y-1.5">{shown.filter((a) => a.date === d).sort((a, b) => a.start.localeCompare(b.start) || compareGrades(a.grade, b.grade)).map((a) => <li key={a.key} className="flex flex-wrap items-baseline gap-x-3 text-sm">
            <span className="font-medium">{groups.find((g) => g.key === a.groupKey)?.title} · {a.subject}</span>
            <span className="text-on-surface-variant">{time12(a.start)} – {time12(paperEnd(a))}</span>
            <span className="text-on-surface-variant">{a.classIds.map((cid) => { const c = classOf(cid); return c ? className(c) : ""; }).filter(Boolean).join(", ")}</span>
          </li>)}</ul>
        </div>)}
        {!byDay.length && <p className="text-sm text-on-surface-variant">No paper has a day yet.</p>}
      </div>
    </Card>

    <Card role="region" aria-label="Instructions for the students">
      <CardHeader title={<span className="flex items-center gap-2"><ListChecks size={16} className="text-secondary" />Instructions for the students</span>}
        subtitle="Printed under the timetable in the PDF and the Excel file. One instruction per line."
        actions={<Badge tone={typed !== null && typed !== savedNotes ? "warning" : ownNotes !== undefined ? "info" : "neutral"}>{typed !== null && typed !== savedNotes ? "Not saved" : ownNotes !== undefined ? "Only this timetable" : notes?.default ? "Same for every timetable" : "None yet"}</Badge>} />
      <div className="space-y-3 px-5 pb-5">
        <Textarea aria-label="Instructions for the students" rows={6} value={noteText} onChange={(e) => setTyped(e.target.value)}
          placeholder={"Wearing the correct uniform and ID tag is mandatory.\nNo student may leave the examination hall during the exam unless it is an emergency."} />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={savingNotes} onClick={() => saveNotes("own")}>Save for this timetable</Button>
          <Button size="sm" variant="outline" disabled={savingNotes} onClick={() => saveNotes("all")}>Save for every timetable</Button>
          {ownNotes !== undefined && <Button size="sm" variant="ghost" disabled={savingNotes} onClick={() => saveNotes("reset")}>Use the school&apos;s instructions</Button>}
          <p className="text-sm text-on-surface-variant">&quot;Save for every timetable&quot; replaces the instructions of all other timetables too.</p>
        </div>
      </div>
    </Card>

    {general.map((text) => <p key={text} role="alert" className="rounded-lg bg-error-container/40 p-3 text-sm text-error">{text}</p>)}
    <div className="flex flex-wrap items-center gap-2">
      {!published && <>
        <Button disabled={busy || !papersCount} onClick={() => save("publish")}><Send size={16} />{busy ? "Saving…" : "Publish timetable"}</Button>
        <Button variant="outline" disabled={busy || !papersCount} onClick={() => save("draft")}>Save draft</Button>
        <p className="text-sm text-on-surface-variant">Publishing shows the timetable to parents and teachers and starts the exam-day morning reminders.{onlyGrade ? ` It publishes the timetable of every grade of ${setName}, not only ${gradeName(onlyGrade)}.` : ""}</p></>}
    </div>
    {moving && cycle && <MoveDialog cycle={cycle} chosen={moving} all={setup.assessments} papers={data.papers} isOff={isOff} label={(a) => `${groups.find((g) => g.key === a.groupKey)?.title ?? gradeName(a.grade)} · ${a.subject}`} onClose={() => setMoving(null)} />}
  </div>;
}

/**
 * Reschedule published papers: one paper (day, start and length) or every paper of a day (the day only). Any date may
 * be chosen, also outside the exam's dates or on a day off: the exam's window grows to hold it. The server checks for
 * clashes, keeps the history and tells families and teachers.
 */
function MoveDialog({ cycle, chosen, all, papers, isOff, label, onClose }: {
  cycle: Cycle; chosen: Assessment[]; all: Assessment[]; papers: Paper[]; isOff: (iso: string) => boolean; label: (a: Assessment) => string; onClose: () => void;
}) {
  const toast = useToast();
  const one = chosen.length === 1 ? chosen[0]! : null;
  const [date, setDate] = useState(one?.date ?? "");
  const [start, setStart] = useState(one?.start || "09:00");
  const [minutes, setMinutes] = useState(Math.round((one?.duration || 2) * 60));
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setError("");
    if (!date) return setError("Choose the new date.");
    if (one && (!start || !(minutes > 0) || minutes > 360)) return setError("Enter the start time and a length of up to 360 minutes.");
    if (reason.trim().length < 5) return setError("Enter a reason with at least five characters.");
    const ids = new Set(chosen.map((a) => a.id));
    // the exam's window must hold the new date and every paper that stays where it is
    const dates = [cycle.start, cycle.end, date, ...all.filter((a) => !ids.has(a.id)).map((a) => a.date)].filter(Boolean).sort();
    setBusy(true);
    try {
      await examAction(cycle.id, "schedule", {
        changes: chosen.map((a) => { const p = papers.find((row) => row.id === a.id); return { paperId: a.id, revision: p?.scheduleRevision || 0, date, start: one ? start : a.start, duration: one ? minutes / 60 : a.duration, venue: p?.venue ?? "", invigilatorId: p?.invigilatorId || "", scheduleStatus: "Scheduled" }; }),
        window: { start: dates[0], end: dates[dates.length - 1] }, reason: reason.trim(), notes: "", notify,
      });
      toast(notify ? "Rescheduled: families and teachers are told" : "Rescheduled");
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not reschedule"); } finally { setBusy(false); }
  };
  return <Modal open onClose={busy ? () => {} : onClose} title={one ? "Reschedule paper" : "Move the papers of a day"} subtitle={one ? label(one) : `${chosen.length} papers of ${dayText(chosen[0]!.date)}`}
    footer={<><Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={submit}>{busy ? "Saving…" : "Reschedule"}</Button></>}>
    <div className="space-y-4">
      {!one && <ul className="rounded-lg bg-surface-container-low p-3 text-sm">{chosen.map((a) => <li key={a.key}>{label(a)} <span className="text-on-surface-variant">· {a.start ? time12(a.start) : "no time"}</span></li>)}</ul>}
      <Field label="New date" hint={date && isOff(date) ? "This date is a weekly off or a holiday. It can still be used." : "Any date, also outside the dates of the exam."}>
        <Input aria-label="New date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      {one && <div className="grid grid-cols-2 gap-3">
        <Field label="Starts at"><Input aria-label="New start time" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Length (minutes)" hint={start && minutes > 0 ? `Ends ${time12(paperEnd({ start, duration: minutes / 60 }))}` : undefined}><Input aria-label="New length in minutes" type="number" min={15} max={360} step={15} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></Field>
      </div>}
      <Field label="Reason" hint="Kept in the history of the timetable, and sent with the notice."><Textarea aria-label="Reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: school closed because of heavy rain" /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />Tell families and teachers</label>
      {error && <p role="alert" className="whitespace-pre-line rounded-lg bg-error-container/40 p-3 text-sm text-error">{error}</p>}
    </div>
  </Modal>;
}
