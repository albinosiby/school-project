"use client";
// Classes & Assignments → a class → Subjects. The list shows every subject of the class with its teacher, attendance,
// exam average and assignments marked. A subject opens its details: the assigned staff, the attendance of its
// lessons, its exams (which results are published, which are not), its planned assignments (which are marked, and
// who is still to be marked) and every student's standing in the subject.
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen } from "lucide-react";
import { Badge, Button, Card, EmptyState, LoadingSkeleton, Stat, type Tone } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { AssignmentSheet, useClassAssignments } from "@/features/exams/AssignmentsBoard";
import type { AssignmentSlot } from "@/features/exams/plannedAssignments";
import type { Cycle, Mark as ExamMark, Paper } from "@/features/exams/types";
import { studentHref, teacherHref, type ClassAttendanceRecord, type ClassStudent, type ClassTeacher } from "./classDetails";
import { classSubjectNames, subjectAssignments, subjectAttendance, subjectExams, subjectStudents, subjectSummary, subjectTeachers } from "./subjectDetails";
import type { Assignment, ClassRow, Period } from "./logic";

type Props = {
  cls: ClassRow; roster: ClassStudent[]; staff: ClassTeacher[]; teaching: Assignment[]; periods: Period[]; attendance: ClassAttendanceRecord[];
  cycles: Cycle[]; papers: Paper[]; marks: ExamMark[]; resultsReady: boolean;
};
const show = (n: number | null, unit = "%") => (n == null ? "—" : `${n}${unit}`);
const stateTone: Record<string, Tone> = { Marked: "success", "Partly marked": "info", "Not marked": "neutral" };

export function ClassSubjects(props: Props) {
  const { cls, roster, staff, teaching, periods, attendance, cycles, papers, marks, resultsReady } = props;
  const planned = useClassAssignments(cls.id);
  const [subject, setSubject] = useState("");
  const [open, setOpen] = useState<AssignmentSlot | null>(null);
  const names = useMemo(() => classSubjectNames(cls, teaching, periods, planned.slots, papers), [cls, teaching, periods, planned.slots, papers]);
  const details = useMemo(() => names.map((name) => {
    const att = subjectAttendance(cls, name, periods, attendance, roster), exams = subjectExams(cls, roster, name, cycles, papers, marks), work = subjectAssignments(name, planned.slots, planned.docs, roster);
    return { name, teachers: subjectTeachers(cls, name, teaching, periods, staff), att, exams, work, summary: subjectSummary({ attendance: att, exams, assignments: work }) };
  }), [names, cls, periods, attendance, roster, cycles, papers, marks, planned.slots, planned.docs, teaching, staff]);
  if (!planned.ready || !resultsReady) return <LoadingSkeleton variant="details" label="Loading subjects…" />;
  if (!names.length) return <Card><EmptyState title="No subjects yet" hint="Subjects appear once the class has teachers assigned, a timetable, or subjects set in Settings." /></Card>;
  const one = details.find((d) => d.name === subject);

  if (!one) return <section aria-label="Subjects" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {details.map((d) => <button key={d.name} type="button" onClick={() => setSubject(d.name)} aria-label={`Open ${d.name}`}
      className="rounded-xl border border-outline-variant/60 bg-surface-container-lowest p-4 text-left transition-colors hover:border-secondary focus-visible:outline-2 focus-visible:outline-secondary">
      <p className="flex items-center gap-2 font-semibold"><BookOpen size={16} className="text-secondary" aria-hidden="true" />{d.name}</p>
      <p className="mt-1 truncate text-sm text-on-surface-variant">{d.teachers.length ? d.teachers.map((t) => t.name).join(", ") : "No teacher assigned"}</p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-xs text-on-surface-variant">Attendance</dt><dd className="font-semibold">{show(d.summary.attendance)}</dd></div>
        <div><dt className="text-xs text-on-surface-variant">Exam average</dt><dd className="font-semibold">{show(d.summary.examAverage)}</dd></div>
        <div><dt className="text-xs text-on-surface-variant">Assignments</dt><dd className="font-semibold">{d.summary.assignmentsTotal ? `${d.summary.assignmentsDone} of ${d.summary.assignmentsTotal}` : "—"}</dd></div>
      </dl>
    </button>)}
  </section>;

  const students = subjectStudents(roster, one.att, one.exams, one.work);
  const sheet = open && one.work.find((a) => a.slot.id === open.id);
  return <section aria-label={`${one.name} details`} className="grid min-w-0 gap-5">
    <Card className="flex flex-wrap items-start justify-between gap-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><BookOpen size={18} className="text-secondary" aria-hidden="true" />{one.name}</h2>
        <p className="mt-1 text-sm text-on-surface-variant">{one.att.perWeek ? `${one.att.perWeek} lesson${one.att.perWeek === 1 ? "" : "s"} a week on the timetable` : "Not on the timetable yet"}</p>
        <div className="mt-3" aria-label="Assigned staff">
          <p className="text-xs font-semibold text-on-surface-variant">Assigned staff</p>
          {one.teachers.length ? <ul className="mt-1 flex flex-wrap gap-2">{one.teachers.map((t) => <li key={t.id || t.name}>{t.id
            ? <Link href={teacherHref(t.id)} className="rounded-full border border-outline-variant/60 px-3 py-1 text-sm font-medium text-secondary hover:underline">{t.name}</Link>
            : <span className="rounded-full border border-outline-variant/60 px-3 py-1 text-sm">{t.name}</span>}</li>)}</ul>
            : <p className="mt-1 text-sm text-on-surface-variant">No teacher is assigned to this subject. Assign one on the Teachers tab.</p>}
        </div>
      </div>
      <Button variant="outline" onClick={() => setSubject("")}><ArrowLeft size={16} />All subjects</Button>
    </Card>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Attendance" value={show(one.summary.attendance)} sub={one.att.lessons ? `${one.att.lessons} lesson${one.att.lessons === 1 ? "" : "s"} marked` : "No lesson attendance yet"} />
      <Stat label="Exam average" value={show(one.summary.examAverage)} sub={`${one.exams.filter((e) => e.published).length} of ${one.exams.length} results published`} />
      <Stat label="Assignments marked" value={one.work.length ? `${one.summary.assignmentsDone} of ${one.work.length}` : "—"} sub={one.work.length ? `${one.work.filter((a) => a.state !== "Marked").length} remaining` : "None planned"} />
      <Stat label="Assignment average" value={show(one.summary.assignmentAverage)} />
    </div>

    <Card role="region" aria-label="Exams" className="min-w-0 overflow-hidden">
      <div className="p-5"><h3 className="font-semibold">Exams</h3><p className="mt-1 text-sm text-on-surface-variant">The {one.name} paper of each exam this class sits. Marks count here once the result is published.</p></div>
      {one.exams.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Exam</th><th className="p-3">Date</th><th className="p-3">Result</th><th className="p-3">Average</th><th className="p-3">Passed</th><th className="p-3">Failed</th><th className="p-3">Pending</th></tr></thead>
        <tbody>{one.exams.map((e) => <tr key={e.id} className="border-t border-outline-variant/50">
          <td className="p-3 font-medium"><Link href={`/exams/${encodeURIComponent(e.id)}`} className="text-secondary hover:underline">{e.title}</Link></td>
          <td className="p-3">{e.date ? fmtDate(e.date) : "—"}</td>
          <td className="p-3"><Badge tone={e.published ? "success" : "warning"}>{e.published ? "Published" : "Not published"}</Badge></td>
          <td className="p-3">{show(e.average)}</td><td className="p-3">{e.published ? e.passed : "—"}</td><td className="p-3">{e.published ? e.failed : "—"}</td><td className="p-3">{e.pending}</td>
        </tr>)}</tbody></table></div> : <p className="px-5 pb-5 text-sm text-on-surface-variant">No exam has a {one.name} paper for this class yet.</p>}
    </Card>

    <Card role="region" aria-label="Assignments" className="min-w-0 overflow-hidden">
      <div className="p-5"><h3 className="font-semibold">Assignments</h3><p className="mt-1 text-sm text-on-surface-variant">The graded assignments planned for {one.name}. Open one to enter or change its marks. Homework is separate and does not count here.</p></div>
      {one.work.length ? <ul className="divide-y divide-outline-variant/50 border-t border-outline-variant/50">{one.work.map((a) => <li key={a.slot.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
        <div className="min-w-0">
          <p className="font-medium">Assignment {a.slot.number} of {a.slot.of}{a.doc?.title ? ` · ${a.doc.title}` : ""} <span className="font-normal text-on-surface-variant">· {a.slot.periodName} · out of {a.slot.maxMarks}{a.doc?.date ? ` · ${fmtDate(a.doc.date)}` : ""}</span></p>
          <p className="mt-0.5 text-sm text-on-surface-variant">{a.marked} of {roster.length} marked{a.average == null ? "" : ` · average ${a.average}%`}</p>
          {a.marked > 0 && a.remaining.length > 0 && <p className="mt-0.5 text-sm"><span className="font-semibold">Still to be marked:</span> {a.remaining.slice(0, 8).map((s) => s.name).join(", ")}{a.remaining.length > 8 ? ` and ${a.remaining.length - 8} more` : ""}</p>}
        </div>
        <div className="flex items-center gap-2"><Badge tone={stateTone[a.state]}>{a.state}</Badge>
          <Button size="sm" variant="outline" onClick={() => setOpen(a.slot)} aria-label={`Assignment ${a.slot.number} of ${a.slot.of}, ${one.name}, ${a.slot.periodName}`}>{a.marked ? "Open marks" : "Enter marks"}</Button></div>
      </li>)}</ul> : <p className="px-5 pb-5 text-sm text-on-surface-variant">No assignments are planned for {one.name}. Set how many it has in <Link href="/settings?section=assessment" className="font-semibold text-secondary hover:underline">Exams &amp; Assignments</Link>.</p>}
    </Card>

    <Card role="region" aria-label="Students in this subject" className="min-w-0 overflow-hidden">
      <div className="p-5"><h3 className="font-semibold">Students</h3><p className="mt-1 text-sm text-on-surface-variant">Each student&apos;s attendance and marks in {one.name}, and how many assignments are still to be marked for them.</p></div>
      {students.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Student</th><th className="p-3">Attendance</th><th className="p-3">Exams</th><th className="p-3">Assignments</th><th className="p-3">Assignments remaining</th></tr></thead>
        <tbody>{students.map((s) => <tr key={s.id} className="border-t border-outline-variant/50">
          <td className="p-3"><Link href={studentHref(s.id)} className="font-medium text-secondary hover:underline">{s.roll ? `${s.roll}. ` : ""}{s.name}</Link></td>
          <td className="p-3">{show(s.attendance)}</td><td className="p-3">{show(s.exams)}</td><td className="p-3">{show(s.assignments)}</td>
          <td className="p-3">{one.work.length ? (s.pending ? <Badge tone="warning">{s.pending} remaining</Badge> : <Badge tone="success">All marked</Badge>) : "—"}</td>
        </tr>)}</tbody></table></div> : <p className="px-5 pb-5 text-sm text-on-surface-variant">This class has no active students.</p>}
    </Card>

    {open && sheet && <AssignmentSheet key={open.id} slot={open} doc={sheet.doc} roster={roster.map((s) => ({ id: s.id, name: s.name, roll: s.roll as string | number | undefined }))} onClose={() => setOpen(null)} onSave={(data) => planned.save(open, data)} />}
  </section>;
}
