"use client";
// /me/attendance: mark class attendance for one of the teacher's periods on a date, the way the teacher app does
// (`ops_attendance/{date}_{classId}_{period}`, marks hold only non-present students), plus own submitted records.
// `?class=&period=&date=` preselect a period (the timetable's "Mark attendance" buttons). The date picker is the
// timetable calendar with red dots on days that still have an unmarked period of the teacher; picking such a day (or one
// of the "days to mark" chips) jumps to its first unmarked period.
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CalendarDays, CheckCircle2, ChevronDown, ClipboardCheck, History, ListChecks, TrendingUp, Users } from "lucide-react";
import { Avatar, Badge, Button, EmptyState, Field, LoadingSkeleton, Select, useToast } from "@/components/ui";
import { Callout, IconTile, Panel, PortalHeader, Ring, Surface } from "@/components/portal/kit";
import { ButtonLink } from "../classes/ui";
import type { AttRec, Mark } from "@/features/ops/logic";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { classIdLabel, classRoster, useTeachingData } from "../teaching";
import { CalendarDialog } from "./AttendanceCalendar";
import { MARKS, attendanceId, fmtDay, initialMarks, ownHistory, presentOf, saveError, slotKey, slotsForDate, teacherRecord, validIso, type Slot } from "./logic";
import { useAttendanceFlags } from "./useAttendanceFlags";

const ON: Record<Mark, string> = { P: "bg-success text-white shadow-sm", A: "bg-error text-on-error shadow-sm", L: "bg-warning text-white shadow-sm", E: "bg-secondary text-on-secondary shadow-sm" };
const COUNT_TONE: Record<Mark, string> = { P: "bg-success-container text-success", A: "bg-error-container text-error", L: "bg-warning-container text-warning", E: "bg-info-container text-secondary" };
const COUNT_LABEL: Record<Mark, string> = { P: "present", A: "absent", L: "late", E: "on leave" };

export function MarkAttendance() {
  const toast = useToast();
  const data = useTeachingData();
  const att = useCollection<AttRec>("ops_attendance", data.teaching);
  const flags = useAttendanceFlags(data, att.rows);
  const today = flags.clock.today;
  const params = useSearchParams();
  const [date, setDate] = useState(() => { const d = params.get("date"); return validIso(d) && d <= today ? d : today; });
  const [slotId, setSlotId] = useState(() => { const c = params.get("class") ?? params.get("classId"), p = Number(params.get("period")); return c && p > 0 ? slotKey({ period: p, classId: c }) : ""; });
  const [picking, setPicking] = useState(false);
  const slots = useMemo(() => slotsForDate(date, data.periods, data.subs), [date, data.periods, data.subs]);
  /** open `d` on its first unmarked period (the current period when that one is unmarked too) */
  const pickDate = (d: string) => {
    const todo = flags.missingOn(d);
    const current = d === date && slot ? slotKey(slot) : "";
    setDate(d);
    setSlotId(todo.some((s) => slotKey(s) === current) ? current : todo.length ? slotKey(todo[0]!) : "");
  };
  // a record opened from the history keeps its own slot even when that period is no longer on the timetable
  const opened = slotId ? att.rows.find((r) => r.teacherId === data.staffId && r.date === date && slotKey({ period: Number(r.period), classId: r.classId }) === slotId) : undefined;
  const slot: Slot | undefined = slots.find((s) => slotKey(s) === slotId) ?? (opened ? { period: Number(opened.period), classId: opened.classId, subject: "", kind: "period" } : slots[0]);
  const roster = slot ? classRoster(data.students, slot.classId) : [];
  const recId = slot ? attendanceId(date, slot.classId, slot.period) : "";
  const saved = att.rows.find((r) => r.id === recId);
  const foreign = !!saved && saved.teacherId !== data.staffId;

  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [dirty, setDirty] = useState(false);
  const sig = `${recId}|${JSON.stringify(saved?.marks ?? null)}|${roster.map((s) => s.id).join(",")}`;
  const [prevSig, setPrevSig] = useState("");
  if (sig !== prevSig) { setPrevSig(sig); setDirty(false); setMarks(initialMarks(roster, saved)); }

  const counts = { P: 0, A: 0, L: 0, E: 0 };
  roster.forEach((s) => { counts[marks[s.id] ?? "P"]++; });
  const setM = (id: string, m: Mark) => { setMarks((x) => ({ ...x, [id]: m })); setDirty(true); };
  const markAll = (m: Mark) => { setMarks(Object.fromEntries(roster.map((s) => [s.id, m]))); setDirty(true); };
  const [saving, setSaving] = useState(false);

  async function submit() {
    const why = saveError({ date, today, rosterSize: roster.length, slot, recordedBy: saved?.teacherId, staffId: data.staffId });
    if (why || !slot) { toast(why || "Pick a period", "error"); return; }
    setSaving(true);
    try {
      const cls = data.classOf(slot.classId);
      const body = teacherRecord({ date, classId: slot.classId, period: slot.period, rosterIds: roster.map((s) => s.id), marks, staffId: data.staffId, grade: cls?.grade, section: cls?.section });
      if (saved) await att.update(recId, body); else await att.create({ id: recId, ...body });
      setDirty(false);
      toast(`Attendance ${saved ? "updated" : "submitted"} · ${counts.P + counts.L}/${roster.length} present`);
    } catch { toast("Could not save attendance", "error"); } finally { setSaving(false); }
  }

  if (!data.teaching) return <Surface><EmptyState title="Only teachers have class attendance" hint="Your account is not a teaching account. Ask the school office if this is wrong." /></Surface>;
  if (!data.ready || !att.ready) return <LoadingSkeleton variant="form" label="Loading attendance…" />;
  const history = ownHistory(att.rows, data.staffId);
  const todo = flags.missingOn(date);
  const todoKeys = new Set(todo.map(slotKey));
  const missed = flags.allMissing;

  return <div className="space-y-5">
    <PortalHeader title="Class attendance" icon={ClipboardCheck} eyebrow="Teaching" subtitle="Mark one of your periods. Only non-present students are stored in the record."
      actions={<ButtonLink href="/me/attendance/trends"><TrendingUp size={16} className="text-secondary" />Attendance trends</ButtonLink>} />

    {missed.length > 0 ? <Surface className="p-4 sm:p-5" role="region" aria-label="Days to mark">
      <div className="flex items-center gap-3">
        <IconTile icon={AlertCircle} tone="danger" size={40} />
        <div className="min-w-0">
          <p className="font-bold text-error">{missed.length} {missed.length === 1 ? "day" : "days"} to mark</p>
          <p className="text-xs text-on-surface-variant">Your periods without a submitted register</p>
        </div>
      </div>
      <ul className="-mx-1 mt-3.5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
        {missed.map((d) => { const n = flags.missingOn(d).length; return <li key={d} className="shrink-0">
          <button type="button" onClick={() => pickDate(d)} aria-pressed={d === date}
            className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 transition-colors",
              d === date ? "bg-error text-on-error ring-error" : "bg-error-container/40 text-on-surface ring-error/25 hover:bg-error-container")}>
            {fmtDay(d)}<span className={cn("rounded-full px-1.5 text-[10px]", d === date ? "bg-on-error/20" : "bg-error-container text-on-error-container")}>{n}</span>
          </button>
        </li>; })}
      </ul>
    </Surface> : data.periods.length + data.subs.length > 0 && <Callout tone="success" icon={CheckCircle2}><span className="font-semibold text-success">All your periods are marked.</span></Callout>}

    <Panel title="Choose a period" subtitle="Pick the date and one of your periods" icon={CalendarDays} tone="purple">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5 text-sm">
          <span className="font-medium text-on-surface">Date</span>
          <button type="button" aria-haspopup="dialog" aria-label={`Date: ${fmtDay(date)} ${date.slice(0, 4)}. Change date`} onClick={() => setPicking(true)}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border border-outline-variant bg-surface-container-lowest px-3 text-left transition-colors hover:border-secondary/40">
            <CalendarDays size={16} className="text-secondary" />
            <span className="flex-1 truncate font-medium" data-testid="att-date">{date === today ? `Today, ${fmtDay(date).slice(5)}` : fmtDay(date)} {date.slice(0, 4)}</span>
            {todo.length > 0 && <span aria-hidden className="size-2 rounded-full bg-error" />}
            <ChevronDown size={16} className="text-outline" />
          </button>
        </div>
        <Field label="Period" hint={slots.length ? (todo.length ? `${todo.length} not marked yet` : undefined) : "You have no periods or substitutions on this day"}>
          <Select value={slot ? slotKey(slot) : ""} onChange={(e) => setSlotId(e.target.value)} disabled={!slots.length && !opened}>
            {slots.map((s) => <option key={slotKey(s)} value={slotKey(s)}>P{s.period} · {classIdLabel(s.classId)} · {s.subject || "—"}{s.kind === "sub" ? " (Substitution)" : ""}{todoKeys.has(slotKey(s)) ? " · not marked" : ""}</option>)}
            {opened && !slots.some((s) => slotKey(s) === slotId) && <option value={slotId}>P{opened.period} · {classIdLabel(opened.classId)} · (recorded)</option>}
            {!slots.length && !opened && <option value="">No periods</option>}
          </Select>
        </Field>
      </div>
      {slot && <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg bg-surface-container-low p-3.5">
        <Ring value={roster.length ? Math.round(((counts.P + counts.L) / roster.length) * 100) : null} size={56} stroke={6} tone="success" label={`${counts.P + counts.L} of ${roster.length} present`}>
          <span className="text-[13px] font-extrabold tabular-nums">{roster.length ? Math.round(((counts.P + counts.L) / roster.length) * 100) : 0}%</span>
        </Ring>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{classIdLabel(slot.classId)} · Period {slot.period}</span>
            <span className="text-on-surface-variant">{roster.length} registered</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {saved && !foreign && <Badge tone="success">Submitted · editable</Badge>}
            {foreign && <Badge tone="warning">Recorded by {data.staffName(saved!.teacherId ?? "")}</Badge>}
            {dirty && <Badge tone="info">Unsaved changes</Badge>}
            {!saved && todoKeys.has(slotKey(slot)) && <Badge tone="danger">Not marked</Badge>}
          </div>
        </div>
      </div>}
    </Panel>
    <CalendarDialog open={picking} onClose={() => setPicking(false)} title="Attendance date" from={date} today={today} last={today} allowRange={false}
      workingDays={flags.clock.workingDays} missing={(d) => flags.missingOn(d).length > 0} missingLabel="Your period here not marked"
      applyLabel={() => "Open this day"} onApply={(p) => pickDate(p.from)} />

    {slot && <Panel title="Roll" icon={Users} subtitle={`${counts.P} present · ${counts.A} absent · ${counts.L} late · ${counts.E} leave`} bodyClassName="!px-0 !pb-0"
      actions={<>
        <Button size="sm" variant="outline" disabled={foreign || !roster.length} onClick={() => markAll("P")}>Mark all present</Button>
        <Button size="sm" variant="outline" disabled={foreign || !roster.length} onClick={() => markAll("A")}>Mark all absent</Button>
      </>}>
      {roster.length > 0 && <div aria-hidden className="mx-5 mb-3 grid grid-cols-4 gap-2">
        {(["P", "A", "L", "E"] as Mark[]).map((m) => <div key={m} className={cn("rounded-md px-2 py-2 text-center", COUNT_TONE[m])}>
          <p className="text-lg font-extrabold leading-6 tabular-nums">{counts[m]}</p><p className="text-[11px] font-medium opacity-90">{COUNT_LABEL[m]}</p>
        </div>)}
      </div>}
      {foreign && <p role="alert" className="mx-5 mb-4 rounded-md bg-warning-container p-3 text-sm text-warning">Attendance already recorded by another teacher for this period. Contact the school office for corrections.</p>}
      {!roster.length ? <EmptyState title="No students in this class" /> : <ul className="divide-y divide-outline-variant/50 border-t border-outline-variant/50">
        {roster.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-surface-container-low/60">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={s.name} size={36} />
            <div className="min-w-0"><p className="truncate font-semibold">{s.name}</p><p className="text-xs text-on-surface-variant">Roll {s.roll ?? "—"}{s.grn ? ` · ${s.grn}` : ""}</p></div>
          </div>
          <div className="flex flex-wrap gap-1 rounded-[12px] bg-surface-container p-1" role="group" aria-label={`Attendance for ${s.name}`}>
            {MARKS.map((o) => <button key={o.v} type="button" aria-pressed={(marks[s.id] ?? "P") === o.v} disabled={foreign} onClick={() => setM(s.id, o.v)}
              className={cn("h-8 cursor-pointer rounded-[9px] px-3 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60",
                (marks[s.id] ?? "P") === o.v ? ON[o.v] : "text-on-surface-variant hover:bg-surface-container-lowest hover:text-on-surface")}>{o.label}</button>)}
          </div>
        </li>)}
      </ul>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/60 bg-surface-container-low/60 px-5 py-4">
        <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant"><ListChecks size={15} className="text-secondary" />Students left on Present are not stored</span>
        <Button onClick={submit} disabled={saving || foreign || !roster.length}>{saved ? "Update attendance" : "Submit attendance"}</Button>
      </div>
    </Panel>}

    <Panel title="My submitted records" icon={History} tone="neutral" subtitle={history.length ? `${history.length} records` : "Nothing submitted yet"} bodyClassName={history.length ? "!px-0 !pb-2" : "!pb-1"}>
      {history.length > 0 && <div className="overflow-x-auto">
        <table aria-label="Attendance history" className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-y border-outline-variant/60 bg-surface-container-low text-xs text-on-surface-variant"><tr><th className="py-2.5 pr-3 pl-5 font-semibold">Date</th><th className="py-2.5 pr-3 font-semibold">Class</th><th className="py-2.5 pr-3 font-semibold">Period</th><th className="py-2.5 pr-3 font-semibold">Present</th><th className="py-2.5 pr-3 font-semibold">Status</th><th className="py-2.5 pr-5"></th></tr></thead>
          <tbody>{history.map((r) => <tr key={r.id} className="border-b border-outline-variant/40 last:border-0 hover:bg-surface-container-low/60">
            <td className="py-2.5 pr-3 pl-5 tabular-nums">{r.date}</td><td className="py-2.5 pr-3 font-semibold">{classIdLabel(r.classId)}</td><td className="py-2.5 pr-3">P{r.period}</td>
            <td className="py-2.5 pr-3 tabular-nums">{presentOf(r)}/{r.total}</td>
            <td className="py-2.5 pr-3">{r.submitted === false ? <Badge tone="neutral">Draft</Badge> : <Badge tone="success">Submitted</Badge>}</td>
            <td className="py-2.5 pr-5 text-right"><Button size="sm" variant="ghost" onClick={() => { setDate(r.date); setSlotId(`${r.period}_${r.classId}`); }}>Open</Button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </Panel>
  </div>;
}
