"use client";
// /me/classes/[classId]: the subject teacher's class page (the teacher app's students_screen.dart, subject view):
// class size, today's register and attendance, shortcuts, the roster (search, sort, each student's profile) and the
// teacher's own homework of the class. The class-teacher tools live on /me/classes/[classId]/manage.
import Link from "next/link";
import { useState } from "react";
import { BookOpen, CalendarCheck, ChevronRight, ClipboardList, GraduationCap, LayoutDashboard, Plus, Users, type LucideIcon } from "lucide-react";
import { Avatar, Badge, Button, LoadingSkeleton, SearchBox, Select } from "@/components/ui";
import { IconTile, Panel, PortalHeader, StatTile, type PortalTone } from "@/components/portal/kit";
import { classIdLabel, todayIso } from "../teaching";
import { useClassData } from "./data";
import { classDays, classHomework, codeOf, countsOf, handIns, homeworkState, overallRate, pct0, pct1, registerOn, standings, type Standing } from "./logic";
import { ButtonLink, MarkBadge, Notice } from "./ui";

const SORTS = ["Roll number", "Name", "Attendance (low first)"] as const;

export function ClassPage({ classId }: { classId: string }) {
  const c = useClassData(classId, { homework: true });
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("Roll number");
  const [all, setAll] = useState(false);
  const label = classIdLabel(classId);
  const back = { href: "/me/classes", label: "My classes" };

  if (!c.data.teaching) return <Notice title="Only teachers have classes" hint="Your account is not a teaching account." />;
  if (!c.ready) return <LoadingSkeleton variant="page" label="Loading the class…" />;
  if (!c.mine || !c.cls) return <Notice back={back} title="This class is not one of yours" hint="You can open classes you teach or are class teacher of." />;

  const today = todayIso();
  const reg = registerOn(c.records, today);
  const counts = reg ? countsOf(reg) : null;
  const rate = overallRate(classDays(c.records));
  const rows = standings(c.roster, c.records, []);
  const low = rows.filter((r) => r.attendance != null && r.attendance < c.minimum);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(({ student: s }) => !needle || [s.name, String(s.roll ?? ""), s.grn, s.admissionNumber].some((v) => String(v ?? "").toLowerCase().includes(needle)))
    .sort((a, b) => sort === "Name" ? a.student.name.localeCompare(b.student.name)
      : sort === "Attendance (low first)" ? (a.attendance ?? 101) - (b.attendance ?? 101) : 0);
  const homework = classHomework(c.homework, classId, today, c.data.staffId);
  const open = homework.filter((h) => homeworkState(h, today) !== "closed");
  const toGrade = homework.reduce((s, h) => s + handIns(h).toGrade, 0);

  return <div className="space-y-5">
    <PortalHeader back={back} icon={Users} eyebrow={c.classTeacher ? "Your class" : "Class"} title={`Class ${label}`} subtitle={c.subjects.length ? `You teach ${c.subjects.join(", ")}${c.classTeacher ? " · you are the class teacher" : ""}` : c.classTeacher ? "You are the class teacher" : "Your class"}
      actions={c.classTeacher ? <ButtonLink href={`/me/classes/${classId}/manage`} variant="primary"><LayoutDashboard size={16} />Manage class</ButtonLink> : undefined} />

    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <StatTile label="Students" value={String(c.roster.length)} sub={c.cls.room ? `Room ${c.cls.room}` : "Active roster"} icon={Users} />
      <StatTile label="Today" value={counts ? `${counts.present + counts.late}/${counts.total}` : "—"} sub={counts ? `${counts.absent} absent · P${reg!.period}` : "Not marked yet"} tone={counts ? "success" : "danger"} icon={CalendarCheck} />
      <StatTile label="Attendance" value={pct1(rate)} sub={rate == null ? "No registers yet" : low.length ? `${low.length} below ${c.minimum}%` : `All above ${c.minimum}%`} tone={rate != null && rate < c.minimum ? "danger" : "purple"} icon={GraduationCap}
        valueClassName={rate != null && rate < c.minimum ? "text-error" : undefined} />
      <StatTile label="Homework" value={String(open.length)} sub={toGrade ? `${toGrade} to grade` : "open"} tone="warning" icon={ClipboardList} />
    </div>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <QuickLink href="/me/attendance" icon={CalendarCheck} tone={counts ? "success" : "danger"} title={counts ? "Attendance" : "Mark attendance"} sub={counts ? "Today's register is in" : "Today's register is missing"} />
      <QuickLink href="/me/homework" icon={ClipboardList} tone="warning" title="Homework" sub="Set and grade assignments" />
      <QuickLink href="/me/marks" icon={GraduationCap} tone="purple" title="Marks" sub="Enter exam marks" />
    </div>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel title="Students" icon={Users} subtitle={`${c.roster.length} in class ${label}`}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row">
          <SearchBox value={q} onChange={setQ} placeholder="Search name, roll or admission no." className="flex-1" />
          <Select aria-label="Sort students" value={sort} onChange={(e) => setSort(e.target.value as (typeof SORTS)[number])} className="sm:w-52">
            {SORTS.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </div>
        {!shown.length ? <p className="py-6 text-center text-sm text-on-surface-variant">{c.roster.length ? "No one matches" : "No students yet"}</p>
          : <ul className="-mx-2 divide-y divide-outline-variant/40" aria-label={`Students of ${label}`}>
            {shown.map((r) => <StudentRow key={r.student.id} r={r} classId={classId} code={reg ? codeOf(reg, r.student.id) : null} minimum={c.minimum} />)}
          </ul>}
      </Panel>

      <Panel title="Assignments" icon={BookOpen} tone="warning" subtitle={homework.length ? `${open.length} open${toGrade ? ` · ${toGrade} to grade` : ""}` : "Nothing set yet"}
        actions={<ButtonLink href="/me/homework" variant="primary" size="sm"><Plus size={14} />New</ButtonLink>}>
        {!homework.length ? <p className="rounded-md bg-surface-container-low p-3.5 text-sm text-on-surface-variant">Post an assignment and parents get it in the parent app, where they can hand in photos or PDFs.</p>
          : <ul className="space-y-2" aria-label="Assignments">
            {(all ? homework : homework.slice(0, 5)).map((h) => {
              const hi = handIns(h), state = homeworkState(h, today);
              return <li key={h.id} className="rounded-md bg-surface-container-low p-3.5 ring-1 ring-outline-variant/40">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-semibold">{h.title}</p><p className="text-xs text-on-surface-variant">{h.subject}{h.due ? ` · due ${h.due.slice(0, 10)}` : ""}</p></div>
                  {state === "scheduled" ? <Badge tone="info">Scheduled</Badge> : state === "closed" ? <Badge>Closed</Badge> : <Badge tone="success">Open</Badge>}
                </div>
                <div className="mt-2 flex items-center gap-2 text-xs text-on-surface-variant">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-container-high"><div className="h-full rounded-full bg-secondary" style={{ width: `${hi.total ? (hi.turnedIn * 100) / hi.total : 0}%` }} /></div>
                  <span className="tabular-nums">{hi.turnedIn}/{hi.total} turned in</span>
                </div>
              </li>;
            })}
          </ul>}
        {!all && homework.length > 5 && <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setAll(true)}>Show all {homework.length}</Button>}
      </Panel>
    </div>
  </div>;
}

function StudentRow({ r, classId, code, minimum }: { r: Standing; classId: string; code: ReturnType<typeof codeOf> | null; minimum: number }) {
  const s = r.student;
  const low = r.attendance != null && r.attendance < minimum;
  return <li>
    <Link href={`/me/classes/${classId}/students/${s.id}`} className="flex items-center gap-3 rounded-md px-2 py-2.5 transition hover:bg-surface-container-low" aria-label={s.name}>
      <Avatar name={s.name} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{s.name}</p>
        <p className="truncate text-xs text-on-surface-variant">{[s.roll ? `Roll ${String(s.roll).padStart(2, "0")}` : "No roll no.", s.grn || s.admissionNumber ? `Adm ${s.grn || s.admissionNumber}` : ""].filter(Boolean).join(" · ")}</p>
      </div>
      {code && code !== "P" && <MarkBadge code={code} />}
      <span className={low ? "rounded-full bg-error-container px-2 py-0.5 text-xs font-bold text-error tabular-nums" : "rounded-full bg-success-container px-2 py-0.5 text-xs font-bold text-success tabular-nums"}>{pct0(r.attendance)}</span>
      <ChevronRight size={18} className="text-outline" />
    </Link>
  </li>;
}

/** a shortcut card: icon tile, title and a muted line */
function QuickLink({ href, icon, tone, title, sub }: { href: string; icon: LucideIcon; tone: PortalTone; title: string; sub: string }) {
  return <Link href={href} className="group flex items-center gap-3 rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-3.5 shadow-card transition hover:-translate-y-0.5 hover:border-secondary/30">
    <IconTile icon={icon} tone={tone} size={40} />
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{title}</span><span className="block truncate text-xs text-on-surface-variant">{sub}</span></span>
    <ChevronRight size={16} className="shrink-0 text-outline transition group-hover:translate-x-0.5 group-hover:text-secondary" />
  </Link>;
}
