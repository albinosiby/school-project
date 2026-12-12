"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BookOpen, Clock, MapPin, School, Users } from "lucide-react";
import { LoadingSkeleton, Avatar, Badge, Button, Card, DataTable, EmptyState, Modal, Stat, Tabs, useToast, type Column } from "@/components/ui";
import type { Cycle, Mark as ExamMark, Paper } from "@/features/exams/types";
import { useAuth } from "@/lib/authContext";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { currentLessons, currentPeriodAttendance, currentPeriodClock, type ClassActivityConfig } from "./classActivity";
import { classExams, classResults, classRoster, classTeachers, classTitle, defaultClassExam, genderCounts, rollPlan, studentHref, teacherHref,
  type ClassAttendanceRecord, type ClassStudent, type ClassTeacher } from "./classDetails";
import { ClassAttendance } from "./ClassAttendance";
import { ClassResults } from "./ClassResults";
import { ClassTeacherCard } from "./ClassTeacherCard";
import { ClassRoomAssignment } from "./ClassRoomAssignment";
import { ClassSubjects } from "./ClassSubjects";
import { TeacherPhone } from "./TeacherPhone";
import { UnassignTeacherAction } from "./UnassignTeacherAction";
import { saveClassTeacher } from "./classTeacherService";
import { ClassTimetable, DailyPeriods, TeacherName, type ClassScheduleData } from "./ClassTimetable";
import type { Assignment, ClassRow, Period, Substitution } from "./logic";
import { placeText, readRoom, type Room } from "@/features/settings/rooms";

const tabItems = [{ id: "overview", label: "Overview" }, { id: "timetable", label: "Timetable" }, { id: "attendance", label: "Attendance" },
  { id: "students", label: "Students" }, { id: "teachers", label: "Teachers" }, { id: "subjects", label: "Subjects" }, { id: "results", label: "Results" }];

export function ClassDetailsView({ classId }: { classId: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const canView = Boolean(user?.schoolId && (user.role === "admin" || user.role === "owner"));
  const classes = useCollection<ClassRow>("classes", canView);
  const school = useCollection<{ id: string; academicYear?: string }>("school", canView);
  const students = useCollection<ClassStudent>("students", canView);
  const staff = useCollection<ClassTeacher>("staff", canView);
  const assignments = useCollection<Assignment>("assignments", canView);
  const periods = useCollection<Period>("ops_periods", canView);
  const substitutions = useCollection<Substitution>("ops_substitutions", canView);
  const attendance = useCollection<ClassAttendanceRecord>("ops_attendance", canView, [["classId", "==", classId]]);
  const config = useCollection<ClassActivityConfig>("set_config", canView);
  const roomCol = useCollection<Partial<Room> & { id: string }>("set_rooms", canView);
  const cycles = useCollection<Cycle>("exm_cycles", canView);
  const papers = useCollection<Paper>("exm_papers", canView);
  const marks = useCollection<ExamMark>("exm_marks", canView, [["classId", "==", classId]]);
  const [tab, setTab] = useState(() => tabItems.find((item) => item.id === params.get("tab"))?.id || "overview");
  const [examId, setExam] = useState("");
  const now = useNow();
  const bell = config.rows.find((row) => row.id === "bell"), regional = config.rows.find((row) => row.id === "regional");
  const clock = useMemo(() => currentPeriodClock(now, bell, regional), [now, bell, regional]);
  const roster = useMemo(() => classRoster(students.rows, classId), [students.rows, classId]);
  const [rolls, setRolls] = useState(false);
  const academicYear = school.rows.find((row) => row.id === "school")?.academicYear ?? "";
  const cls = classes.rows.find((row) => row.id === classId);
  const teachers = useMemo(() => cls ? classTeachers(cls, assignments.rows, periods.rows, staff.rows) : [], [cls, assignments.rows, periods.rows, staff.rows]);
  const lesson = useMemo(() => currentLessons(clock, periods.rows, substitutions.rows, staff.rows).get(classId), [clock, periods.rows, substitutions.rows, staff.rows, classId]);
  const present = useMemo(() => currentPeriodAttendance(clock, attendance.rows).get(classId), [clock, attendance.rows, classId]);
  const back = <Link href="/classes" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-secondary hover:underline"><ArrowLeft size={16} aria-hidden="true" />Back to classes</Link>;
  if (!canView || (classes.ready && !cls)) return <div>{back}<Card><EmptyState title="Class record unavailable" hint="The class may have been removed or may not be available to your account." /></Card></div>;
  if (!cls || ![classes, students, staff, assignments, periods, substitutions, attendance, config].every((source) => source.ready)) return <div>{back}<LoadingSkeleton variant="details" label="Loading class details…" /></div>;
  const genders = genderCounts(roster);
  // the class's classroom as kept in Settings → Rooms: where it is, its seating and its property
  const rooms = roomCol.rows.filter((row) => !row.deleted).map(readRoom);
  const room = rooms.find((row) => row.kind === "classroom" && row.classId === classId);
  const roomHref = `/settings?section=capacity${cls.room ? `&room=${encodeURIComponent(cls.room)}` : ""}`;
  const saveRoom = async (roomId: string) => {
    const next = rooms.find((row) => row.id === roomId);
    if (room && room.id !== roomId) await roomCol.update(room.id, { classId: "" });
    if (next) await roomCol.update(next.id, { classId });
    await classes.update(classId, { room: next?.number ?? "" });
  };
  const examOptions = classExams(cls, cycles.rows, papers.rows);
  const cycle = examOptions.find((row) => row.id === examId) || defaultClassExam(cls, cycles.rows, papers.rows);
  const performance = classResults(cls, roster, cycle, papers.rows, marks.rows);
  const resultsReady = cycles.ready && papers.ready && marks.ready;
  const schedule: ClassScheduleData = { classId, clock, bell, regional, periods: periods.rows, substitutions: substitutions.rows, staff: staff.rows, attendance: attendance.rows };
  const studentColumns: Column<ClassStudent>[] = [
    { key: "name", header: "Student", sortValue: (student) => student.name, render: (student) => <div className="flex items-center gap-3"><Avatar name={student.name} /><div><Link href={studentHref(student.id)} className="font-semibold text-secondary hover:underline" onClick={(event) => event.stopPropagation()}>{student.name}</Link><p className="mt-0.5 text-xs text-on-surface-variant">{student.admissionNumber || student.grn || "Admission number not recorded"}</p></div></div> },
    { key: "roll", header: "Roll number", sortValue: (student) => Number(student.roll) || Infinity, render: (student) => student.roll || "Not assigned" },
    { key: "gender", header: "Gender", render: (student) => student.gender || "Not recorded" },
    { key: "guardian", header: "Guardian", render: (student) => student.guardian || "Not recorded" },
    { key: "phone", header: "Contact", render: (student) => student.phone || "Not recorded" },
  ];
  const teacherColumns: Column<(typeof teachers)[number]>[] = [
    { key: "name", header: "Teacher", sortValue: (teacher) => teacher.name, render: (teacher) => <div className="flex items-center gap-3"><Avatar name={teacher.name} /><div><TeacherName id={teacher.staff?.id} name={teacher.name} />{teacher.id === cls.classTeacherId && <div className="mt-1"><Badge tone="info">Class teacher</Badge></div>}</div></div> },
    { key: "subjects", header: "Subjects in this class", render: (teacher) => teacher.subjects.length ? <div className="flex flex-wrap gap-1.5">{teacher.subjects.map((subject) => <Badge key={subject}>{subject}</Badge>)}</div> : <span className="text-on-surface-variant">No subject assigned in this class</span> },
    { key: "phone", header: "Phone", render: (teacher) => <TeacherPhone teacher={teacher.staff} /> },
    { key: "actions", header: "Actions", render: (teacher) => <UnassignTeacherAction teacher={teacher} cls={cls} staff={staff.rows} assignments={assignments.rows} periods={periods.rows} /> },
  ];

  return <div className="min-w-0">
    {back}
    <Card className="mb-5 flex flex-wrap items-center gap-5 p-5 sm:p-6">
      <div className="grid size-16 shrink-0 place-items-center rounded-lg bg-info-container text-secondary"><School size={30} aria-hidden="true" /></div>
      <div className="min-w-0 flex-1"><p className="mb-1 text-xs font-medium uppercase tracking-wider text-on-surface-variant">Class details</p><h1 className="t-headline-lg break-words">{classTitle(cls)}</h1>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-on-surface-variant"><MapPin size={15} aria-hidden="true" />{[cls.room ? `Room ${cls.room}` : "Room not assigned", room ? placeText(room) : "", cls.wing].filter(Boolean).join(" · ")}</p></div>
      {roomCol.ready && <ClassRoomAssignment key={cls.id} cls={cls} rooms={rooms} onSave={saveRoom} />}
    </Card>

    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Stat label="Total students" value={genders.total} icon={<Users size={16} />} />
      <Stat label="Boys" value={genders.boys} /><Stat label="Girls" value={genders.girls} />
      <Stat label="Present this period" value={clock.state !== "period" ? "—" : present?.state === "marked" ? `${present.present} / ${present.total}` : present ? "Unavailable" : "Not marked"} />
      <Stat label="Pass percentage" value={!resultsReady ? "—" : performance.percentage == null ? "Not available" : `${performance.percentage}%`} sub={cycle ? `${performance.assessed} assessed` : undefined} />
    </div>
    {genders.other > 0 && <p className="mb-4 text-xs text-on-surface-variant">{genders.other} student{genders.other === 1 ? "" : "s"} with another or unrecorded gender included in the total.</p>}

    <div className="mb-5 grid min-w-0 gap-4 lg:grid-cols-2">
      <ClassTeacherCard key={cls.id} cls={cls} classes={classes.rows} staff={staff.rows} onSave={(patch) => saveClassTeacher(cls.id, patch.classTeacherId || "")} />
      <Card role="region" aria-label="Current lesson" className="min-w-0 border-secondary/15 bg-info-container/30 p-5"><h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface-variant"><Clock size={14} aria-hidden="true" />Current lesson</h2>
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-base font-semibold">{clock.state === "period" ? lesson?.conflict ? "Timetable conflict" : lesson?.subject || "No class scheduled" : clock.label}</p>
          {clock.state === "period" && <Badge tone="info">{clock.label}</Badge>}</div>
        {clock.state === "period" && lesson && !lesson.conflict && <p className="mt-1 text-sm text-on-surface-variant">{lesson.substitute ? "Substitute teacher" : "Scheduled teacher"}: <TeacherName id={lesson.teacherId} name={lesson.teacher} /></p>}
        {clock.from && clock.to && <p className="mt-2 text-xs tabular-nums text-on-surface-variant">{clock.from}–{clock.to}</p>}
      </Card>
    </div>

    <Tabs className="mb-5" value={tab} onChange={setTab} items={tabItems.map((item) => ({ ...item, count: item.id === "students" ? roster.length : item.id === "teachers" ? teachers.length : undefined }))} />
    <div role="tabpanel" aria-label={tabItems.find((item) => item.id === tab)?.label}>
      {tab === "overview" && <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <Card className="min-w-0 overflow-hidden"><div className="p-5"><h2 className="text-lg font-semibold">Today’s periods</h2><p className="mt-1 text-sm text-on-surface-variant">{clock.date} · {clock.day}</p></div><div className="pb-4"><DailyPeriods data={schedule} date={clock.date} /></div></Card>
        <div className="min-w-0 space-y-5 self-start">
        <Card role="region" aria-label="Classroom" className="min-w-0 p-5"><div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Classroom</h2>
          {cls.room && <Link href={roomHref} className="text-sm font-semibold text-secondary hover:underline">{room ? "Open in Rooms" : "Add room details"}</Link>}</div>
          {!cls.room ? <p className="text-sm text-on-surface-variant">No room yet. Use Assign room above to give the class a free classroom.</p> : <>
            <p className="flex items-center gap-2"><span className="rounded-lg bg-info-container px-2.5 py-1 font-mono text-sm font-bold text-secondary">{cls.room}</span><span className="text-sm text-on-surface-variant">{room ? [room.name, placeText(room)].filter(Boolean).join(" · ") || "Block and floor not set" : "Its details are not added in Rooms yet"}</span></p>
            {room && <>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">{([["Benches", room.benches], ["Tables", room.tables], ["Seats", room.seats]] as const).map(([label, value]) =>
                <div key={label} className="rounded-lg bg-surface-container-low py-1.5"><dd className="font-mono font-bold">{value || "—"}</dd><dt className="text-[11px] text-on-surface-variant">{label}</dt></div>)}</dl>
              {room.seats > 0 && <p className="mt-3 text-sm"><b>{roster.length}</b> of {room.seats} seats occupied · {roster.length > room.seats ? `${roster.length - room.seats} over` : `${room.seats - roster.length} free`}</p>}
              {room.items.length > 0 ? <ul aria-label="Property" className="mt-3 flex flex-wrap gap-1.5">{room.items.map((item) => <li key={item.name} className="rounded-full bg-surface-container px-2.5 py-0.5 text-xs">{item.name}{item.qty > 1 && <b className="ml-1">×{item.qty}</b>}</li>)}</ul>
                : <p className="mt-3 text-xs text-on-surface-variant">No property listed for this room.</p>}
              {room.notes && <p className="mt-2 text-xs text-on-surface-variant">{room.notes}</p>}
            </>}
          </>}
        </Card>
        <Card className="min-w-0 p-5"><h2 className="mb-4 text-lg font-semibold">Class information</h2><dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
          <dt className="text-on-surface-variant">Class ID</dt><dd className="break-all font-mono text-xs">{cls.id}</dd>
          <dt className="text-on-surface-variant">Room</dt><dd>{cls.room ? [cls.room, room ? placeText(room) : ""].filter(Boolean).join(" · ") : "Not assigned"}</dd>
          <dt className="text-on-surface-variant">Wing</dt><dd>{cls.wing || "Not recorded"}</dd>
          <dt className="text-on-surface-variant">Capacity</dt><dd>{cls.capacity ?? "Not configured"}</dd>
          <dt className="text-on-surface-variant">Subjects</dt><dd>{new Set([...(cls.subjects ?? []), ...teachers.flatMap((teacher) => teacher.subjects)]).size}</dd>
          <dt className="text-on-surface-variant">Teachers</dt><dd>{teachers.length}</dd>
        </dl><p className="mt-5 flex items-start gap-2 text-xs text-on-surface-variant"><BookOpen size={15} aria-hidden="true" className="shrink-0" />{cycle ? `Pass percentage: ${cycle.title || cycle.short}.` : "No published exam results for this class."}</p></Card>
        </div>
      </div>}
      {tab === "timetable" && <ClassTimetable data={schedule} cls={cls} initialDate={/^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "") ? params.get("date")! : undefined} />}
      {tab === "attendance" && <ClassAttendance data={schedule} roster={roster} />}
      {tab === "students" && <Card className="min-w-0 overflow-hidden"><div className="flex flex-wrap items-start justify-between gap-3 p-5"><div><h2 className="text-lg font-semibold">Students</h2><p className="mt-1 text-sm text-on-surface-variant">{genders.total} total · {genders.boys} boys · {genders.girls} girls. Select a student to open their profile.</p></div>
          {roster.length > 0 && <Button variant="outline" size="sm" onClick={() => setRolls(true)}>Assign roll numbers</Button>}</div>
        {rolls && <AssignRolls roster={roster} title={classTitle(cls)} academicYear={academicYear} onClose={() => setRolls(false)}
          onAssign={async (plan) => { for (const row of plan) await students.update(row.id, { roll: row.roll, rollAcademicYear: academicYear } as Partial<ClassStudent>); await classes.update(cls.id, { rollRevision: (cls.rollRevision ?? 0) + 1 } as Partial<ClassRow>); }} />}
        <DataTable rows={roster} columns={studentColumns} pageSize={10} searchText={(student) => `${student.name} ${student.grn || ""} ${student.admissionNumber || ""}`} onRowClick={(student) => router.push(studentHref(student.id))} />
      </Card>}
      {tab === "teachers" && <Card className="min-w-0 overflow-hidden"><div className="p-5"><h2 className="text-lg font-semibold">Teachers</h2><p className="mt-1 text-sm text-on-surface-variant">The class teacher and teachers assigned through class subjects or the weekly timetable.</p></div>
        <DataTable rows={teachers} columns={teacherColumns} pageSize={10} searchText={(teacher) => `${teacher.name} ${teacher.subjects.join(" ")}`} onRowClick={(teacher) => { if (teacher.staff) router.push(teacherHref(teacher.staff.id)); }} />
      </Card>}
      {tab === "subjects" && <ClassSubjects cls={cls} roster={roster} staff={staff.rows} teaching={assignments.rows} periods={periods.rows} attendance={attendance.rows} cycles={cycles.rows} papers={papers.rows} marks={marks.rows} resultsReady={resultsReady} />}
      {tab === "results" && <ClassResults cycles={examOptions} cycle={cycle} result={performance} ready={resultsReady} onSelect={setExam} />}
    </div>
  </div>;
}

/** Renumber every student of the division 1..N in name order, after a look at the plan. */
function AssignRolls({ roster, title, academicYear, onClose, onAssign }: { roster: ClassStudent[]; title: string; academicYear: string; onClose: () => void; onAssign: (plan: ReturnType<typeof rollPlan>) => Promise<void> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = useMemo(() => rollPlan(roster), [roster]);
  const changed = plan.filter((row) => row.previous !== row.roll).length;
  return <Modal open onClose={() => { if (!busy) onClose(); }} title="Assign roll numbers" subtitle={`${title} · ${plan.length} students, numbered 1 to ${plan.length} in name order`}
    footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || !changed} onClick={async () => {
      setBusy(true); setError("");
      try { await onAssign(plan); toast(`Roll numbers assigned to ${plan.length} students`); onClose(); }
      catch (cause) { setError("Could not assign roll numbers: " + (cause instanceof Error ? cause.message : "Unknown error")); setBusy(false); }
    }}>{busy ? "Assigning…" : changed ? `Assign ${changed} roll number${changed === 1 ? "" : "s"}` : "Already in order"}</Button></>}>
    <p className="mb-3 text-sm text-on-surface-variant">{changed ? `${changed} of ${plan.length} students get a new number${academicYear ? ` for ${academicYear}` : ""}. Attendance and marks already recorded keep their student links.` : "Every student already has the number this order gives."}</p>
    <div className="max-h-72 overflow-y-auto rounded-lg border border-outline-variant/60"><table className="w-full text-left text-sm"><thead className="bg-surface-container-low text-xs text-on-surface-variant"><tr><th className="p-2">Roll</th><th className="p-2">Student</th><th className="p-2">Was</th></tr></thead>
      <tbody>{plan.map((row) => <tr key={row.id} className="border-t border-outline-variant/40"><td className="p-2 font-mono">{row.roll}</td><td className="p-2">{row.name}</td><td className="p-2 text-on-surface-variant">{row.previous || "Not assigned"}</td></tr>)}</tbody></table></div>
    {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
  </Modal>;
}
