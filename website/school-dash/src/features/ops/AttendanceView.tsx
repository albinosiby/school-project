"use client";
import { useMemo, useState } from "react";
import { Check, Clock, Save, ShieldCheck, Users, X } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, ProgressBar, Select, Stat, useToast } from "@/components/ui";
import { classStream, isSeniorGrade, streamsForGrade, type AcademicClass } from "@/lib/academicStreams";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { useAttendancePolicy } from "@/lib/useAttendancePolicy";
import { GRADES, SECTIONS, activeStudent, classIdOf, clsLabel, studentClassId, todayIso, type StaffRef } from "./shared";
import { adminDayId, adminDayRecord, attPct, attendanceSaveError, dayRecords, derive, latestPerDate, latestRecord, type AttRec, type Mark } from "./logic";

export { derive } from "./logic";
type Stu = { id: string; name: string; grn: string; grade: string; section: string; classId?: string; roll?: number; status?: string; deleted?: boolean };
/**
 * ops_attendance (data contract section 4). id `{date}_{classId}_{period}`; `marks` lists only students who are NOT present
 * (a missing key means present). Teachers write one record per period; the admin's day-level record uses period 0 (section 9).
 * Drafts (submitted:false) and soft-deleted records are ignored (section 13.6).
 */
type Rec = AttRec;
const OPTS: { v: Mark; label: string; icon: React.ReactNode; on: string }[] = [
  { v: "P", label: "Present", icon: <Check size={14} />, on: "bg-success text-white border-success" },
  { v: "A", label: "Absent", icon: <X size={14} />, on: "bg-error text-on-error border-error" },
  { v: "L", label: "Late", icon: <Clock size={14} />, on: "bg-warning text-white border-warning" },
  { v: "E", label: "Excused", icon: <ShieldCheck size={14} />, on: "bg-secondary text-on-secondary border-secondary" },
];

export function AttendanceView() {
  const toast = useToast();
  const attendancePolicy = useAttendancePolicy();
  const students = useCollection<Stu>("students").rows;
  const classes = useCollection<AcademicClass>("classes").rows;
  const staff = useCollection<StaffRef>("staff").rows;
  const att = useCollection<Rec>("ops_attendance");
  const [date, setDate] = useState(todayIso()); const [grade, setGrade] = useState("10"); const [section, setSection] = useState("B");
  const [pick, setPick] = useState<string | null>(null);
  const [stream, setStream] = useState("");
  const streams = streamsForGrade(classes, grade);
  const sections = stream ? classes.filter((row) => row.grade === grade && classStream(row) === stream).map((row) => row.section).sort() : SECTIONS;
  const classId = classIdOf(grade, section, stream);
  const adminId = adminDayId(date, classId);
  const roster = useMemo(() => students.filter((s) => activeStudent(s) && studentClassId(s) === classId).sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0) || a.name.localeCompare(b.name)), [students, classId]);

  const recs = useMemo(() => dayRecords(att.rows, classId, date), [att.rows, classId, date]);
  const latest = useMemo(() => latestRecord(recs), [recs]);
  const shown = recs.find((r) => r.id === pick) ?? latest;
  const saved = recs.find((r) => r.id === adminId);
  const teacherName = (r: Rec) => r.markedBy === "admin" ? "Admin" : staff.find((s) => s.id === r.teacherId)?.name ?? r.teacherId ?? "Teacher";

  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [dirty, setDirty] = useState(false);
  const sig = `${classId}|${date}|${shown?.id ?? ""}|${JSON.stringify(shown?.marks ?? null)}|${roster.length}`;
  // "" so the first render also loads the shown record (rows can already be cached when the screen opens)
  const [prevSig, setPrevSig] = useState("");
  if (sig !== prevSig) {
    setPrevSig(sig); setDirty(false);
    setMarks(shown ? Object.fromEntries(roster.map((s) => { const m = shown.marks?.[s.id]; return [s.id, (m === "A" || m === "L" || m === "E" ? m : "P") as Mark]; })) : {});
  }

  const marked = roster.filter((s) => marks[s.id]).length;
  const local = { P: 0, A: 0, L: 0, E: 0 };
  roster.forEach((s) => { const m = marks[s.id]; if (m) local[m]++; });
  // clean view of a submitted record: counts come straight from total + marks; once the admin edits, from the edited roster
  const stat = shown && !dirty ? derive(shown) : { ...local, total: roster.length };
  const pct = attPct(stat);
  const setM = (sid: string, m: Mark) => { setMarks((x) => ({ ...x, [sid]: m })); setDirty(true); };
  const leave = () => !dirty || window.confirm("Discard the unsaved attendance changes?");
  const markAll = (m: Mark) => { setMarks(Object.fromEntries(roster.map((s) => [s.id, m]))); setDirty(true); };

  const [saving, setSaving] = useState(false);
  async function save() {
    const why = attendanceSaveError({ date, today: todayIso(), rosterSize: roster.length, marked });
    if (why) { toast(why, "error"); return; }
    setSaving(true);
    try {
      const body = adminDayRecord({ date, grade, section, rosterIds: roster.map((s) => s.id), marks, classId });
      // the admin record may exist as a draft / soft-deleted doc: overwrite it so it counts again
      const exists = att.rows.some((r) => r.id === adminId);
      if (exists) await att.update(adminId, { ...body, deleted: false } as never); else await att.create({ id: adminId, ...body } as never);
      setPick(null); setDirty(false); toast(`Attendance saved for Grade ${grade}-${section}, ${date}`);
    } catch { toast("Could not save attendance", "error"); } finally { setSaving(false); }
  }

  // one line per date for the class: its latest submitted record
  const history = useMemo(() => latestPerDate(att.rows, classId, 5), [att.rows, classId]);
  const periodRecs = recs.filter((r) => Number(r.period) > 0).sort((a, b) => Number(a.period) - Number(b.period));

  return (
    <div>
      <PageHeader title="Attendance" subtitle="Period records submitted by teachers, with the latest shown per class and day. Admin can still mark the whole day."
        actions={<Button onClick={save} disabled={!dirty || !roster.length || saving}><Save size={16} />{saved ? "Update Attendance" : "Save Attendance"}</Button>} />
      <Card className="mb-5 grid gap-4 p-4 sm:grid-cols-3">
        <Field label="Date"><Input type="date" value={date} max={todayIso()} onChange={(e) => { if (e.target.value && leave()) { setDate(e.target.value); setPick(null); } }} /></Field>
        <Field label="Grade"><Select value={grade} onChange={(e) => { if (leave()) { setGrade(e.target.value); setStream(""); setPick(null); } }}>{GRADES.map((g) => <option key={g} value={g}>Grade {g}</option>)}</Select></Field>
        {isSeniorGrade(grade) && streams.length > 0 && <Field label="Stream"><Select value={stream} onChange={(e) => {
          if (!leave()) return;
          const id = e.target.value; setStream(id); setPick(null);
          setSection(classes.filter((row) => row.grade === grade && classStream(row) === id).map((row) => row.section).sort()[0] ?? "A");
        }}><option value="">No stream</option>{streams.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</Select></Field>}
        <Field label="Section"><Select value={section} onChange={(e) => { if (leave()) { setSection(e.target.value); setPick(null); } }}>{sections.map((g) => <option key={g}>{g}</option>)}</Select></Field>
      </Card>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Students" value={stat.total} icon={<Users size={16} />} />
        <Stat label="Present" value={stat.P} sub={`${pct}%`} subTone="success" />
        <Stat label="Absent" value={stat.A} subTone="danger" sub={stat.A ? "Follow up" : undefined} />
        <Stat label="Late" value={stat.L} sub={stat.E ? `${stat.E} excused` : undefined} />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_300px]">
        <Card>
          <CardHeader title={`${clsLabel(classId)} roll`}
            subtitle={shown ? `${Number(shown.period) > 0 ? `Period ${shown.period}` : "Day record"} · ${teacherName(shown)}${dirty ? " · edited, not saved" : ""}${shown === latest ? " · latest submitted" : ""}` : `${marked} of ${roster.length} marked · no submitted record yet`}
            actions={<><Button size="sm" variant="outline" disabled={!roster.length} onClick={() => markAll("P")}>Mark all present</Button><Button size="sm" variant="ghost" disabled={!roster.length} onClick={() => markAll("A")}>All absent</Button></>} />
          {roster.length === 0 ? <EmptyState title="No students in this class" hint="Pick another grade or section, or add students through Admissions." /> : (
            <ul className="divide-y divide-outline-variant/40">
              {roster.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="flex items-center gap-3"><Avatar name={s.name} /><div><div className="font-semibold">{s.name}</div><div className="t-caption font-mono text-outline">{s.grn}</div></div></div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`Attendance for ${s.name}`}>
                    {OPTS.map((o) => (
                      <button key={o.v} aria-pressed={marks[s.id] === o.v} onClick={() => setM(s.id, o.v)}
                        className={cn("flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold", marks[s.id] === o.v ? o.on : "border-outline-variant text-on-surface-variant hover:bg-surface-container")}>{o.icon}{o.label}</button>))}
                  </div>
                </li>))}
            </ul>)}
        </Card>
        <Card>
          <CardHeader title="Class summary" />
          <div className="space-y-4 p-5 pt-2">
            <div><div className="mb-1 flex justify-between text-sm"><span>Attendance on {date}</span><span className="font-mono">{pct}%</span></div><ProgressBar value={pct} tone={!attendancePolicy.ready ? "muted" : pct >= attendancePolicy.minimumFor(grade) ? "success" : "danger"} /></div>
            <div><h4 className="t-label-caps mb-2 text-on-surface-variant">Records for this day</h4>
              {recs.length === 0 ? <p className="text-on-surface-variant">Nothing submitted yet.</p> : (
                <ul className="space-y-1.5 text-sm">{[...periodRecs, ...(saved ? [saved] : [])].map((r) => { const d = derive(r);
                  return <li key={r.id}><button onClick={() => leave() && setPick(r.id)} className={cn("flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-left hover:bg-surface-container-low", shown?.id === r.id && "bg-info-container")}>
                    <span className="min-w-0"><span className="font-semibold">{Number(r.period) > 0 ? `P${r.period}` : "Day"}</span> <span className="t-caption text-outline">{teacherName(r)}</span></span>
                    <span className="shrink-0 font-mono text-xs">{d.P}P · {d.A}A · {d.L}L</span></button></li>; })}</ul>)}
              {recs.length > 1 && latest && <p className="t-caption mt-2 text-outline">Latest: <Badge tone="brand">{Number(latest.period) > 0 ? `Period ${latest.period}` : "Admin day record"}</Badge></p>}</div>
            <div><h4 className="t-label-caps mb-2 text-on-surface-variant">Recent days</h4>
              {history.length === 0 ? <p className="text-on-surface-variant">No saved records yet.</p> : (
                <ul className="space-y-1.5 text-sm">{history.map((h) => { const d = derive(h); const p = attPct(d);
                  return <li key={h.id}><button className="flex w-full cursor-pointer justify-between rounded px-2 py-1 hover:bg-surface-container-low" onClick={() => { if (leave()) { setDate(h.date); setPick(null); } }}><span>{h.date}</span><span className="font-mono">{p}%</span></button></li>; })}</ul>)}</div>
          </div>
        </Card>
      </div>
    </div>
  );
}
