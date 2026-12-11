"use client";
import Link from "next/link";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { useMemo, useState } from "react";
import { ArrowRight, Bus, CheckCheck, ChevronLeft, ChevronRight, CircleDollarSign, ClipboardList, GraduationCap, Megaphone, MessageSquare, UserPlus, UserX, UserCheck } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Modal, ProgressBar, Select, Tabs, useToast } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { cn } from "@/lib/cn";
import { inr } from "@/lib/format";
import { isTeachingStaff } from "@/features/people/staffProfiles";
import { isWeeklyOff, runningPeriods, type CalendarEntry } from "@/features/settings/academicStructure";
import { entriesOn, upcomingEntries, useSchoolYear } from "@/features/settings/schoolYear";
import { useCalendarActivities } from "./activities";
import { DashHeader } from "./DashHeader";
import { ReasonModal, useApprovalActions } from "./approvals-shared";
import { CrewDecideModal } from "@/features/transport/CrewLeaveDecision";
import type { CrewLeave } from "@/features/transport/types";
import {
  errMsg, fmtDay, fmtSubmitted, KIND_LABEL, KIND_ORDER, MON, MONTHS, monthGrid, parse, pctOf,
  type Alert, type Notif, type Staff, nowLocal } from "./data";
import { checkedInStaff, latestDayRecords, dayAttendance, deriveAlerts, isOverdue, staffOnLeave, type AttRec, type BusLite, type InvoiceLite, type LeaveLite, type LiveAlert, type PeriodLite, type SubLite } from "./logic";

type Student = { id: string; status?: string; deleted?: boolean; admissionNumber?: string; admissionDate?: string; offerId?: string; grade?: string; section?: string; classId?: string };
type Payment = { id: string; amount: number; date: string };
type FeeInvoice = InvoiceLite & { no?: string; student?: string; grade?: string; section?: string };
type ClassLite = { id: string; grade: string; section: string };
type PaperLite = { id: string; cycleId: string; grade: string; subject: string; date: string; start?: string; scheduleStatus?: string };

/* ---------------- quick actions ---------------- */
const ACTIONS = [
  { href: "/admissions", label: "Admit student", icon: UserPlus },
  { href: "/fees", label: "Collect fee", icon: CircleDollarSign },
  { href: "/communication", label: "Send circular", icon: Megaphone },
  { href: "/tasks", label: "Assign task", icon: ClipboardList },
  { href: "/attendance", label: "Attendance", icon: UserCheck },
  { href: "/exams", label: "Exams & results", icon: GraduationCap },
] as const;
function QuickActions() {
  return (
    <nav aria-label="Quick actions" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {ACTIONS.map(({ href, label, icon: I }) => (
        <Link key={href} href={href} className="flex items-center gap-2.5 rounded-xl border border-outline-variant/60 bg-surface px-3.5 py-3 text-sm font-semibold hover:bg-surface-container-low">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><I size={16} /></span>{label}</Link>))}
    </nav>
  );
}

/* ---------------- today at school (attendance, staff, cover, exams) ---------------- */
const t12 = (t?: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(t ?? ""); if (!m) return t ?? ""; const h = Number(m[1]); return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };
const Fact = ({ label, value, note, tone, href }: { label: string; value: React.ReactNode; note: string; tone?: "danger" | "success" | "neutral" | "warning"; href?: string }) => {
  const body = <div className={cn("h-full rounded-lg bg-surface-container-low p-3", href && "hover:bg-surface-container")}>
    <p className="text-xs text-on-surface-variant">{label}</p>
    <p className="mt-1 text-xl font-semibold">{value}</p>
    <Badge tone={tone} className="mt-1">{note}</Badge></div>;
  return href ? <Link href={href} className="block">{body}</Link> : body;
};
function TodayAtSchool() {
  const { date: TODAY } = useSchoolClock();
  const { rows: students } = useCollection<Student>("students");
  const { rows: classes } = useCollection<ClassLite>("classes");
  const { rows: staff } = useCollection<Staff>("staff");
  const { rows: att } = useCollection<AttRec>("ops_attendance", true, [["date", "==", TODAY]]);
  const { rows: staffAtt } = useCollection<{ id: string; staffId?: string; date?: string; in?: string; out?: string; status?: string }>("staff_attendance", true, [["date", "==", TODAY]]);
  const { rows: leaves } = useCollection<LeaveLite>("staff_leaves");
  const { rows: periods } = useCollection<PeriodLite>("ops_periods");
  const { rows: subs } = useCollection<SubLite>("ops_substitutions");
  const { rows: papers } = useCollection<PaperLite>("exm_papers", true, [["date", "==", TODAY]]);
  const activeStudents = students.filter((s) => !s.deleted && (!s.status || s.status === "Active"));
  const classIds = new Set(activeStudents.map((s) => s.classId || (s.grade && s.section ? `cls_${s.grade}${s.section}` : "")).filter(Boolean));
  const markedIds = new Set([...latestDayRecords(att, TODAY).keys()].filter((id) => classIds.has(id)));
  const { absent, pct } = dayAttendance(activeStudents.length ? (classIds.size ? att.filter((r) => classIds.has(r.classId)) : att) : [], TODAY);
  const nameOf = (id: string) => { const c = classes.find((x) => x.id === id); return c ? `${c.grade}-${c.section}` : id.replace(/^cls_/, ""); };
  const unmarked = [...classIds].filter((id) => !markedIds.has(id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }));
  const onLeave = staffOnLeave(staff, leaves, TODAY).size;
  const checkedIn = checkedInStaff(staff, staffAtt, TODAY);
  const cover = deriveAlerts({ today: TODAY, staff, leaves, periods, subs, invoices: [], buses: [] }).filter((a) => a.kind === "substitute" && a.status === "open").length;
  const exams = papers.filter((p) => p.date === TODAY && p.scheduleStatus !== "Cancelled" && p.scheduleStatus !== "Postponed").sort((a, b) => `${a.start}`.localeCompare(`${b.start}`) || `${a.grade}`.localeCompare(`${b.grade}`, undefined, { numeric: true }));
  return (
    <Card className="mb-6 p-5">
      <section aria-label="Today at school">
        <h2 className="font-semibold">Today at school</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Fact label="Student attendance" href="/attendance" value={pct === null ? "—" : `${pct.toFixed(1)}%`}
            note={pct === null ? (activeStudents.length ? "Not marked yet" : "No students") : `${absent} absent`} tone={pct === null ? "neutral" : absent ? "danger" : "success"} />
          <Fact label="Classes marked" href="/attendance" value={<>{markedIds.size}<span className="ml-1 text-sm font-normal text-outline">/ {classIds.size}</span></>}
            note={unmarked.length ? `${unmarked.length} to mark` : classIds.size ? "All marked" : "No classes"} tone={unmarked.length ? "warning" : "success"} />
          <Fact label="Staff checked in" href="/staff" value={<>{checkedIn}<span className="ml-1 text-sm font-normal text-outline">/ {staff.length}</span></>}
            note={`${onLeave} on leave`} tone={onLeave ? "warning" : "success"} />
          <Fact label="Periods needing cover" value={cover} note={cover ? "Assign a substitute" : "All covered"} tone={cover ? "danger" : "success"} />
        </div>
        {unmarked.length > 0 && <div className="mt-4">
          <p className="text-xs font-semibold text-on-surface-variant">Attendance not marked</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {unmarked.slice(0, 12).map((id) => <Link key={id} href={`/classes/${id}`} className="rounded-full border border-outline-variant/60 px-2.5 py-0.5 text-xs hover:bg-surface-container-low">{nameOf(id)}</Link>)}
            {unmarked.length > 12 && <span className="px-1 py-0.5 text-xs text-outline">+{unmarked.length - 12} more</span>}</div></div>}
        <div className="mt-4">
          <p className="text-xs font-semibold text-on-surface-variant">Exams today</p>
          {exams.length === 0 ? <p className="mt-1.5 text-sm text-outline">No exam papers today.</p> : <ul className="mt-1.5 divide-y divide-outline-variant/40">
            {exams.map((p) => <li key={p.id}><Link href={`/exams/${p.cycleId}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-primary">
              <span className="min-w-0 truncate"><span className="font-semibold">Grade {p.grade}</span> · {p.subject}</span>
              <span className="shrink-0 font-mono text-xs text-outline">{t12(p.start)}</span></Link></li>)}</ul>}
        </div>
      </section>
    </Card>
  );
}

/* ---------------- fees summary (fee_payments / fee_invoices) ---------------- */
const Fig = ({ label, value, tone }: { label: string; value: string; tone?: string }) => <div><p className="text-xs text-on-surface-variant">{label}</p><p className={cn("mt-0.5 text-lg font-semibold", tone)}>{value}</p></div>;
function FeesSummary() {
  const { date: TODAY } = useSchoolClock();
  const monthStart = `${TODAY.slice(0, 7)}-01`;
  const monthEnd = `${TODAY.slice(0, 7)}-31`;
  // fee_payments.date is the LOCAL yyyy-mm-dd (fees todayIso), same as TODAY
  const { rows: pays } = useCollection<Payment>("fee_payments", true, [["date", ">=", monthStart]]);
  const { rows: invs } = useCollection<FeeInvoice>("fee_invoices", true, [["balance", ">", 0]]);
  const sum = (xs: number[]) => xs.reduce((a, x) => a + (Number(x) || 0), 0);
  const month = pays.filter((p) => p.date >= monthStart && p.date <= monthEnd);
  const collectedToday = sum(month.filter((p) => p.date === TODAY).map((p) => p.amount));
  const collectedMonth = sum(month.map((p) => p.amount));
  const outstanding = sum(invs.map((i) => i.balance));
  const overdue = invs.filter((i) => isOverdue(i, TODAY)).sort((a, b) => (Number(b.balance) || 0) - (Number(a.balance) || 0));
  const overdueAmt = sum(overdue.map((i) => i.balance));
  // still to collect on invoices due by the end of this month (overdue ones included)
  const dueByMonthEnd = sum(invs.filter((i) => isOverdue(i, TODAY) || (!!i.due && i.due <= monthEnd)).map((i) => i.balance));
  const target = collectedMonth + dueByMonthEnd;
  return (
    <Card className="mb-6 p-5">
      <section aria-label="Fees summary">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Fees summary</h2><Link href="/fees" className="flex items-center gap-1 text-xs font-semibold text-primary">Open fees <ArrowRight size={12} /></Link></div>
        <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Fig label="Collected today" value={inr(collectedToday)} />
          <Fig label={`Collected in ${MONTHS[Number(TODAY.slice(5, 7)) - 1]}`} value={inr(collectedMonth)} />
          <Fig label="Outstanding" value={inr(outstanding)} />
          <Fig label="Overdue" value={inr(overdueAmt)} tone={overdue.length ? "text-error" : undefined} />
        </div>
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs text-on-surface-variant"><span>Collected this month against what is due by month end</span><span className="font-mono">{target ? `${Math.round(pctOf(collectedMonth, target))}%` : "—"}</span></div>
          <ProgressBar value={pctOf(collectedMonth, target)} tone="success" />
        </div>
        <p className="mt-4 text-xs font-semibold text-on-surface-variant">Overdue accounts{overdue.length ? ` (${overdue.length})` : ""}</p>
        {overdue.length === 0 ? <p className="mt-1.5 text-sm text-outline">No overdue accounts.</p> : <ul className="mt-1.5 divide-y divide-outline-variant/40">
          {overdue.slice(0, 5).map((i) => <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate"><span className="font-semibold">{i.student || i.no || i.id}</span>{i.grade && <span className="text-outline"> · {i.grade}{i.section ? `-${i.section}` : ""}</span>}</span>
            <span className="shrink-0 text-right"><span className="font-semibold text-error">{inr(Number(i.balance) || 0)}</span>{i.due && <span className="ml-2 font-mono text-xs text-outline">due {fmtDay(i.due)}</span>}</span></li>)}</ul>}
        {overdue.length > 5 && <Link href="/fees" className="mt-2 inline-block text-xs font-semibold text-primary">See all {overdue.length} overdue accounts</Link>}
      </section>
    </Card>
  );
}

/* ---------------- approvals inbox ---------------- */
function ApprovalsInbox() {
  const { rows, approve, reject, crew, crewLeaveOf } = useApprovalActions();
  const [crewApprove, setCrewApprove] = useState<CrewLeave | null>(null);
  const [tab, setTab] = useState("all");
  const [sel, setSel] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<string[] | null>(null);
  const pending = rows.filter((r) => r.status === "pending");
  const view = pending.filter((r) => tab === "all" || r.kind === tab);
  const shown = view.slice(0, 5);
  const tabs = [{ id: "all", label: "All", count: pending.length }, ...KIND_ORDER.map((k) => ({ id: k, label: KIND_LABEL[k], count: pending.filter((r) => r.kind === k).length }))];
  const selIds = sel.filter((id) => pending.some((p) => p.id === id));
  return (
    <Card>
      <CardHeader title={<span className="flex flex-wrap items-center gap-3">Administrative Approvals Inbox <Badge tone={pending.length ? "danger" : "success"}>{pending.length} Pending Action</Badge></span>}
        subtitle="Statutory requests requiring Head of Institution authorization."
        actions={<Button variant="outline" size="sm" disabled={!selIds.length} onClick={async () => { await approve(selIds); setSel([]); }}><CheckCheck size={14} />Batch Approve{selIds.length ? ` (${selIds.length})` : ""}</Button>} />
      <div className="px-5 pb-3"><Tabs items={tabs} value={tab} onChange={(t) => { setTab(t); setSel([]); }} /></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead><tr className="border-y border-outline-variant/60 bg-surface-container-low text-[11px]">
            <th className="w-10 py-2.5 pl-5"><Checkbox aria-label="Select all" checked={shown.length > 0 && shown.every((r) => sel.includes(r.id))}
              onChange={(e) => setSel(e.target.checked ? shown.map((r) => r.id) : [])} /></th>
            {["Requester", "Category & Scope", "Remarks & Justification", "Submitted", "Action"].map((h) => <th key={h} className="px-3 py-2.5 t-label-caps !text-[11px] text-on-surface-variant">{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-outline-variant/40 last:border-0">
                <td className="py-3 pl-5"><Checkbox aria-label={`Select ${r.requester}`} checked={sel.includes(r.id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.id] : sel.filter((x) => x !== r.id))} /></td>
                <td className="px-3 py-3"><div className="flex items-center gap-2"><Avatar name={r.requester} size={32} /><div><p className="font-semibold">{r.requester}</p><p className="text-xs text-outline">{r.ref}</p></div></div></td>
                <td className="px-3 py-3"><Badge tone={r.kind === "leave" ? "warning" : r.kind === "fee" ? "success" : r.kind === "pass" ? "danger" : "brand"}>{r.title}</Badge><p className="mt-1 max-w-[220px] truncate font-mono text-xs text-outline" title={r.detail}>{r.detail}</p></td>
                <td className="max-w-[220px] px-3 py-3 text-xs text-on-surface-variant">{r.remark}</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-on-surface-variant">{fmtSubmitted(r.submitted)}</td>
                <td className="px-3 py-3"><div className="flex gap-2"><Button size="sm" onClick={() => { const l = crewLeaveOf(r.id); if (l) setCrewApprove(l); else void approve([r.id]); }}>Approve</Button><Button size="sm" variant="outline" className="!text-error" onClick={() => setRejecting([r.id])}>Reject</Button></div></td>
              </tr>))}
          </tbody>
        </table>
        {shown.length === 0 && <EmptyState title="All caught up" hint="No pending approvals in this category." />}
      </div>
      <div className="flex items-center justify-between px-5 py-3 text-sm text-on-surface-variant">
        <span>Showing {shown.length} of {view.length} critical approvals</span>
        <Link href="/approvals" className="inline-flex items-center gap-1 font-semibold text-secondary">Open Complete Approvals Desk <ArrowRight size={14} /></Link>
      </div>
      <ReasonModal ids={rejecting} title="Reject request" onClose={() => setRejecting(null)} onSubmit={async (ids, reason) => { await reject(ids, reason); setSel([]); }} />
      {crewApprove && <CrewDecideModal leave={crewApprove} to="Approved" data={crew} onClose={() => setCrewApprove(null)} />}
    </Card>
  );
}

/* ---------------- urgent alerts ---------------- */
function Alerts() {
  const { date: TODAY } = useSchoolClock();
  // dash_alerts holds only demo / legacy rows (nothing in the live system writes it); the real alerts are derived
  const { rows: legacy, update } = useCollection<Alert>("dash_alerts");
  const { rows: staff } = useCollection<Staff>("staff");
  const { rows: leaves } = useCollection<LeaveLite>("staff_leaves");
  const { rows: periods } = useCollection<PeriodLite>("ops_periods");
  const { rows: subs } = useCollection<SubLite>("ops_substitutions");
  const { rows: invoices } = useCollection<InvoiceLite>("fee_invoices");
  const { rows: buses } = useCollection<BusLite>("tr_buses");
  const live = useMemo(() => deriveAlerts({ today: TODAY, staff, leaves, periods, subs, invoices, buses }), [TODAY, staff, leaves, periods, subs, invoices, buses]);
  const rows: (Alert | LiveAlert)[] = [...live, ...legacy];
  const { create: notify } = useCollection<Notif>("notifications");
  const toast = useToast();
  const [assign, setAssign] = useState<Alert | null>(null);
  const [sub, setSub] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); return true; } catch (e) { toast(errMsg(e), "error"); return false; } finally { setBusy(false); }
  };
  const open = rows.filter((a) => a.status === "open").length;
  const teachers = staff.filter((s) => s.status === "Active" && isTeachingStaff(s));
  const icon = { substitute: UserX, fee: CircleDollarSign, transit: Bus } as const;
  const tint = { substitute: "border-warning/30 bg-warning-container/60", fee: "border-error/20 bg-error-container/50", transit: "border-outline-variant/60 bg-surface-container-low" } as const;
  return (
    <Card className="mb-6 p-5">
      <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><span className="size-2.5 rounded-full bg-error" />Urgent Operational Alerts</h2><span className="font-mono text-xs text-outline">{open} Action{open === 1 ? "" : "s"}</span></div>
      <div className="space-y-3">
        {rows.length === 0 && <p className="rounded-lg bg-surface-container-low p-3 text-sm text-outline">No operational alerts right now.</p>}
        {rows.map((a) => { const I = icon[a.kind]; const res = a.status === "resolved"; return (
          <div key={a.id} className={cn("rounded-lg border p-3", res ? "border-success/30 bg-success-container/50" : tint[a.kind])}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2"><I size={16} className={res ? "text-success" : "text-on-surface-variant"} /><span className="text-xs font-bold tracking-wide">{a.title}</span></div>
              <span className="font-mono text-[11px] text-outline">{a.tag}</span></div>
            <p className="mt-1.5 text-sm">{res ? (a.kind === "substitute" ? `${a.body} Covered by ${a.substitute}.` : a.kind === "fee" ? `WhatsApp reminders queued for ${a.tag} (simulated).` : `${a.body} (acknowledged)`) : a.body}</p>
            {!res && "derived" in a && <div className="mt-2 flex justify-end"><Link href={a.href}><Button size="sm" variant="outline">{a.kind === "substitute" ? "Assign cover" : a.kind === "fee" ? "Open fees" : "Open transport"} <ArrowRight size={12} /></Button></Link></div>}
            {!res && !("derived" in a) && <div className="mt-2 flex justify-end">
              {a.kind === "substitute" && <Button size="sm" className="!bg-warning" disabled={busy} onClick={() => { setAssign(a); setSub(""); }}>Assign <ArrowRight size={12} /></Button>}
              {a.kind === "fee" && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => { await update(a.id, { status: "resolved" }); await notify({ category: "finance", title: "Fee Reminder", body: `WhatsApp reminders dispatched for ${a.tag} (simulated)`, createdAt: nowLocal(), read: false } as never); }, `WhatsApp reminders queued for ${a.tag} (simulated)`)}><MessageSquare size={13} />WhatsApp</Button>}
              {a.kind === "transit" && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => update(a.id, { status: "resolved" }), "Alert acknowledged")}>Acknowledge</Button>}</div>}
          </div>); })}
      </div>
      <Modal open={!!assign} onClose={() => setAssign(null)} title="Assign substitute" subtitle={assign?.body}
        footer={<><Button variant="outline" onClick={() => setAssign(null)}>Cancel</Button>
          <Button disabled={!sub || busy} onClick={async () => {
            const t = teachers.find((s) => s.id === sub); const al = assign;
            if (!t || !al) return;
            const ok = await run(async () => {
              await update(al.id, { status: "resolved", substitute: t.name });
              await notify({ category: "urgent", title: "Substitute assigned", body: `${t.name} will cover ${al.tag} — ${al.body}`, createdAt: nowLocal(), read: false } as never);
            }, `${t.name} assigned as substitute`);
            if (ok) setAssign(null);
          }}>Assign substitute</Button></>}>
        <Field label="Available teaching staff" required hint={teachers.length ? undefined : "No active teaching staff found — add staff under Staff & HR."}><Select value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Select a teacher…</option>
          {teachers.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.department} ({s.role})</option>)}</Select></Field>
      </Modal>
    </Card>
  );
}

/* ---------------- academic calendar (the year set in Settings, and the events added by hand) ---------------- */
const KIND: Record<CalendarEntry["kind"], { name: string; dot: string; chip: string }> = {
  exam: { name: "Exam", dot: "bg-warning", chip: "bg-warning-container text-on-surface" },
  holiday: { name: "Holiday", dot: "bg-success", chip: "bg-success-container text-success" },
  term: { name: "Term", dot: "bg-secondary", chip: "bg-info-container text-secondary" },
  event: { name: "Event", dot: "bg-violet-500", chip: "bg-violet-100 text-violet-800" },
  meeting: { name: "Meeting", dot: "bg-sky-500", chip: "bg-sky-100 text-sky-800" },
  live: { name: "Live class", dot: "bg-pink-500", chip: "bg-pink-100 text-pink-800" },
};
function YearCalendarCard() {
  const { date: TODAY } = useSchoolClock();
  const year = useSchoolYear();
  const activities = useCalendarActivities();
  const [ym, setYm] = useState(() => { const d = parse(TODAY); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [pick, setPick] = useState<string | null>(null);
  const grid = useMemo(() => monthGrid(ym.y, ym.m), [ym]);
  const entries = [...year.entries, ...activities.entries];
  const list = pick ? entriesOn(entries, pick) : upcomingEntries(entries, TODAY).slice(0, 6);
  const terms = runningPeriods(year.hierarchies, TODAY);
  const shift = (d: number) => setYm((x) => { const n = x.m + d; return n < 0 ? { y: x.y - 1, m: 11 } : n > 11 ? { y: x.y + 1, m: 0 } : { ...x, m: n }; });
  return (
    <Card className="p-5">
      <section aria-label="Academic calendar">
        <div className="flex items-start justify-between gap-2">
          <div><h2 className="font-semibold">Academic calendar</h2>
            <p className="text-xs text-outline">{year.dates ? `${fmtDay(year.dates.start)} – ${fmtDay(year.dates.end)}` : "The academic year has no dates yet"}{terms.length ? ` · ${terms.join(", ")}` : ""}</p></div>
          <Link href="/calendar" className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">Open <ArrowRight size={12} /></Link>
        </div>
        {year.ready && !year.dates && entries.length === 0 && <p className="mt-3 rounded-lg bg-warning-container/60 p-3 text-sm">Nothing is set for the year. <Link href="/settings?section=year" className="font-semibold text-secondary hover:underline">Set the academic year</Link>.</p>}
        <div className="mt-3 flex items-center justify-between text-sm font-semibold"><span>{MONTHS[ym.m]} {ym.y}</span>
          <span><button aria-label="Previous month" onClick={() => shift(-1)} className="cursor-pointer p-1"><ChevronLeft size={16} /></button><button aria-label="Next month" onClick={() => shift(1)} className="cursor-pointer p-1"><ChevronRight size={16} /></button></span></div>
        <div className="mt-2 grid grid-cols-7 gap-y-1 text-center text-xs">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="py-1 font-mono text-outline">{d}</span>)}
          {grid.map((c) => { const on = entriesOn(entries, c.iso); const off = isWeeklyOff(c.iso, year.schoolOff); const isToday = c.iso === TODAY, isPick = c.iso === pick;
            const mark = on.find((e) => e.kind === "holiday") ?? on.find((e) => e.kind === "exam") ?? on[0]; return (
            <button key={c.iso} onClick={() => setPick(isPick ? null : c.iso)} aria-label={`${fmtDay(c.iso)}${on.length ? `: ${on.map((e) => e.label).join(", ")}` : ""}`}
              className={cn("relative mx-auto grid size-8 cursor-pointer place-items-center rounded-lg", !c.inMonth && "text-outline/40", off && c.inMonth && "text-outline",
                mark?.kind === "holiday" && c.inMonth && "bg-success-container/70", mark?.kind === "exam" && c.inMonth && "bg-warning-container/70",
                isToday && "!bg-secondary font-bold !text-on-secondary", isPick && !isToday && "!bg-info-container font-bold !text-secondary")}>
              {c.day}{mark && <span className={cn("absolute bottom-0.5 size-1 rounded-full", KIND[mark.kind].dot, isToday && "!bg-white")} />}</button>); })}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-on-surface-variant">{(["exam", "holiday", "term", "event", "meeting", "live"] as const).map((k) => <span key={k} className="flex items-center gap-1"><span className={cn("size-2 rounded-full", KIND[k].dot)} />{KIND[k].name}</span>)}</div>
        <div className="mt-4 space-y-2">
          <p className="flex items-center justify-between text-xs font-semibold text-on-surface-variant">{pick ? `On ${fmtDay(pick)}` : "Coming up"}{pick && <button className="cursor-pointer text-secondary" onClick={() => setPick(null)}>Clear</button>}</p>
          {list.length === 0 && <p className="rounded-lg bg-surface-container-low p-3 text-sm text-outline">{pick ? "Nothing on this day." : "Nothing coming up."}</p>}
          {list.map((e) => { const d = parse(e.start); const last = e.end && e.end !== e.start ? e.end : ""; return (
            <Link key={e.key} href="/calendar" className="flex items-center gap-3 rounded-lg bg-surface-container-low p-2.5 hover:bg-surface-container">
              <span className={cn("grid w-11 shrink-0 place-items-center rounded py-1 text-center", KIND[e.kind].chip)}><span className="text-[10px] font-bold">{MON[d.getMonth()]}</span><span className="text-base font-bold leading-4">{String(d.getDate()).padStart(2, "0")}</span></span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{e.label}{e.kind === "term" ? " begins" : ""}</span>
                <span className="block truncate text-xs text-outline">{[KIND[e.kind].name, last ? `to ${fmtDay(last)}` : "", e.tag].filter(Boolean).join(" · ")}</span></span></Link>); })}
        </div>
      </section>
    </Card>
  );
}

export function DashboardView() {
  return (
    <>
      <DashHeader active="dashboard" />
      <QuickActions />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0"><TodayAtSchool /><FeesSummary /><ApprovalsInbox /></div>
        <div className="min-w-0"><Alerts /><YearCalendarCard /></div>
      </div>
    </>
  );
}
