"use client";
// Staff portal › Live classes: the teacher's own live_classes (client-filtered by teacherId, soft-deleted ones hidden),
// scheduling a new Google Meet session with the fields the teacher app's LiveClassesAdapter writes, cancelling
// (deleted: true, status: "cancelled") and join counts from the live_classes/{id}/joins subcollection.
import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { CalendarClock, Clock, History, Link2, MonitorPlay, Plus, Radio, Users, Video } from "lucide-react";
import { Badge, Button, Field, Input, Modal, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { IconTile, PortalHeader, PortalTabs, StatTile, type PortalTone } from "@/components/portal/kit";
import { EmptyBlock } from "../behaviour/bits";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/authContext";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { classIdLabel } from "@/lib/academicStreams";
import { liveCancelPatch, liveClassDoc, liveFormErrors, livePhase, myClassIds, subjectsFor, today, type LiveClassDoc, type LiveForm, type LivePhase } from "../exams";

type Teaching = { id: string; teacherId?: string; classId?: string; subject?: string };

/** live join counts: `live_classes/{id}/joins` has one doc per member who tapped Join (teachers may read it) */
function useJoinCounts(schoolId: string, key: string) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!schoolId || !key) return;
    const ids = key.split("\0");
    const stops = ids.map((id) => onSnapshot(collection(db, "schools", schoolId, "live_classes", id, "joins"),
      (snap) => setCounts((c) => (c[id] === snap.size ? c : { ...c, [id]: snap.size })), () => {}));
    return () => stops.forEach((stop) => stop());
  }, [schoolId, key]);
  return counts;
}

const phaseBadge = (phase: LivePhase) => phase === "open" ? <Badge tone="success">Live now</Badge> : phase === "ended" ? <Badge tone="neutral">Ended</Badge>
  : phase === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : <Badge tone="brand">Scheduled</Badge>;

const PHASE_TONE: Record<LivePhase, PortalTone> = { open: "success", scheduled: "brand", ended: "neutral", cancelled: "danger" };

const blankForm = (classId = ""): LiveForm => ({ classId, subject: "", title: "", date: today(), time: "16:30", mins: 45, link: "" });

export function LiveView() {
  const toast = useToast();
  const { user } = useAuth();
  const { staffId, teaching } = useStaffProfile();
  const live = useCollection<LiveClassDoc>("live_classes", teaching);
  const classes = useCollection<{ id: string; grade?: string; section?: string; classTeacherId?: string }>("classes", teaching);
  const assignments = useCollection<Teaching>("assignments", teaching, [["teacherId", "==", staffId]]);
  const periods = useCollection<Teaching>("ops_periods", teaching, [["teacherId", "==", staffId]]);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [form, setForm] = useState<LiveForm | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof LiveForm, string>>>({});
  const [busy, setBusy] = useState(false);
  const mine = live.rows.filter((r) => r.teacherId === staffId && !r.deleted).sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  const joins = useJoinCounts(user?.schoolId ?? "", mine.map((r) => r.id).join("\0"));
  if (!teaching) return <EmptyBlock icon={MonitorPlay} title="Only teachers schedule live classes" hint="Live classes are run by teaching staff for their classes." />;

  const now = new Date();
  const withPhase = mine.map((r) => ({ row: r, phase: livePhase(r, now) }));
  const shown = withPhase.filter(({ phase }) => (tab === "upcoming" ? phase === "scheduled" || phase === "open" : phase === "ended" || phase === "cancelled"));
  const classIds = myClassIds(staffId, assignments.rows, periods.rows, classes.rows);
  const subjects = form ? subjectsFor(form.classId, staffId, assignments.rows, periods.rows) : [];

  const openForm = () => { setErrors({}); setForm(blankForm(classIds[0] ?? "")); };
  const set = (patch: Partial<LiveForm>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const save = async () => {
    if (!form) return;
    const next = liveFormErrors(form);
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await live.create({ ...liveClassDoc(form, `Class ${classIdLabel(form.classId)}`, new Date().toISOString()), teacherId: staffId } as unknown as Omit<LiveClassDoc, "id">);
      toast("Live class scheduled");
      setForm(null);
    } catch (error) { toast(error instanceof Error && error.message ? error.message : "Could not schedule the class", "error"); }
    finally { setBusy(false); }
  };
  const cancel = async (row: LiveClassDoc) => {
    if (!window.confirm(`Cancel "${row.title}"? Students and parents will no longer see it.`)) return;
    try { await live.update(row.id, liveCancelPatch()); toast("Live class cancelled"); }
    catch (error) { toast(error instanceof Error && error.message ? error.message : "Could not cancel the class", "error"); }
  };

  const count = (...p: LivePhase[]) => withPhase.filter(({ phase }) => p.includes(phase)).length;
  const totalJoins = mine.reduce((n, r) => n + Math.max(joins[r.id] ?? 0, r.joined ?? 0), 0);

  return <div className="space-y-6">
    <PortalHeader title="Live classes" icon={MonitorPlay} eyebrow="Students & parents" subtitle="Schedule Google Meet sessions for your classes; students and parents get the link in their app."
      actions={<Button className="!rounded-full" onClick={openForm}><Plus size={16} />Schedule live class</Button>} />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="Live right now" value={count("open")} icon={Radio} tone={count("open") ? "success" : "neutral"} />
      <StatTile label="Coming up" value={count("scheduled")} icon={CalendarClock} tone="brand" />
      <StatTile label="Held so far" value={count("ended")} icon={History} tone="purple" />
      <StatTile label="Total joins" value={totalJoins} icon={Users} tone="warning" />
    </div>
    <PortalTabs label="Live classes" items={[{ id: "upcoming", label: "Upcoming", icon: CalendarClock }, { id: "past", label: "Past", icon: History }]} value={tab} onChange={(id) => setTab(id)} />
    {!live.ready ? <p className="text-on-surface-variant">Loading…</p>
      : !shown.length ? <EmptyBlock icon={Video} title={tab === "upcoming" ? "No upcoming live classes" : "No past live classes"} hint={tab === "upcoming" ? "Schedule one to share a Google Meet link with a class." : undefined} />
      : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ row, phase }) => <article key={row.id} aria-label={row.title} className={cn("flex h-full flex-col rounded-lg border bg-surface-container-lowest p-4 shadow-card",
          phase === "open" ? "border-success/40 ring-2 ring-success/15" : "border-outline-variant/80")}>
          <div className="flex items-start gap-3">
            <IconTile icon={phase === "open" ? Radio : Video} tone={PHASE_TONE[phase]} size={42} />
            <div className="min-w-0 flex-1"><p className="font-semibold">{row.title}</p><p className="truncate text-xs text-on-surface-variant">{row.audience || `Class ${classIdLabel(row.classId)}`}{row.subject ? ` · ${row.subject}` : ""}</p></div>
            {phaseBadge(phase)}
          </div>
          <dl className="mt-3.5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-md bg-surface-container-low px-3 py-2.5 text-sm">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-on-surface-variant"><Clock size={13} aria-hidden />When</dt><dd className="font-medium">{row.date} {row.time} · {row.mins} min</dd>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-on-surface-variant"><Users size={13} aria-hidden />Joined</dt><dd aria-label={`Joined ${row.title}`} className="font-semibold tabular-nums">{Math.max(joins[row.id] ?? 0, row.joined ?? 0)}</dd>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-on-surface-variant"><Link2 size={13} aria-hidden />Link</dt><dd className="truncate">{row.link ? <a href={row.link} target="_blank" rel="noreferrer" className="text-secondary hover:underline">{row.link}</a> : "In-app room"}</dd>
          </dl>
          {(phase === "scheduled" || phase === "open") && <>
            <div aria-hidden className="min-h-3 flex-1" />
            <div className="flex justify-end border-t border-outline-variant/60 pt-3">
              <Button size="sm" variant="ghost" className="!rounded-full text-error hover:!bg-error-container" aria-label={`Cancel ${row.title}`} onClick={() => cancel(row)}>Cancel</Button>
            </div>
          </>}
        </article>)}
      </div>}
    <Modal open={!!form} onClose={() => setForm(null)} title="Schedule live class" subtitle="A Google Meet session for one of your classes"
      footer={<><Button variant="ghost" onClick={() => setForm(null)}>Close</Button><Button onClick={save} disabled={busy}>Schedule</Button></>}>
      {form && <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Class" required error={errors.classId}>
          <Select value={form.classId} onChange={(e) => set({ classId: e.target.value, subject: "" })}>
            <option value="">Select class</option>{classIds.map((id) => <option key={id} value={id}>{classIdLabel(id)}</option>)}
          </Select>
        </Field>
        <Field label="Subject" required error={errors.subject} hint={form.classId && !subjects.length ? "No subject of yours is assigned to this class" : undefined}>
          <Select value={form.subject} onChange={(e) => set({ subject: e.target.value })}>
            <option value="">Select subject</option>{subjects.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Title" required error={errors.title} className="sm:col-span-2"><Input value={form.title} maxLength={200} placeholder="e.g. Quadratic equations — doubt clearing" onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Date" required error={errors.date}><Input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="Start time" required error={errors.time}><Input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} /></Field>
        <Field label="Duration (minutes)" required error={errors.mins}><Input type="number" min={5} max={480} value={form.mins} onChange={(e) => set({ mins: Number(e.target.value) })} /></Field>
        <Field label="Google Meet link" required error={errors.link} hint="Create the meeting in Google Meet and paste its link here"><Input value={form.link} placeholder="https://meet.google.com/abc-defg-hij" onChange={(e) => set({ link: e.target.value })} /></Field>
      </div>}
    </Modal>
  </div>;
}
