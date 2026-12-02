"use client";
// Leave & check-in (contract §2 /me/leave): the teacher app's Apply Leave / Leave Management / self-log screens on the web.
// Own `staff_leaves` (+ the admin inbox mirror in `approvals`), the leave balance from `set_leave_policy`, own
// `staff_attendance` days and `staff_regularizations`. Every write is the app's document shape (logic.ts).
import { useMemo, useState } from "react";
import { AlarmClock, CalendarCheck, CalendarDays, CalendarPlus, ClipboardList, Hourglass, History, Scale, Wrench } from "lucide-react";
import { Callout, Panel, PortalHeader, PortalTabs, Ring, StatTile, Surface } from "@/components/portal/kit";
import { Badge, Button, DataTable, EmptyState, Field, Input, Modal, ProgressBar, Select, Textarea, useToast, type Column } from "@/components/ui";
import { t12, useLeavePolicy } from "@/features/people/checkins";
import { mirrorRow } from "@/features/people/leaves";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { isoNow, todayIso } from "../shared";
import { CheckInCard, useMyDays } from "./CheckInCard";
import {
  balanceOf, byNewest, emptyLeaveDraft, emptyRegDraft, leaveDoc, newLeaveId, newRegId, regularizationDoc, REG_TYPES, statusTone,
  validateLeave, validateRegularization, withdrawnDoc, type LeaveDraft, type PortalLeave, type PortalRegularization, type RegDraft, type StaffDay,
} from "./logic";
import { deletePortalDoc, setPortalDoc } from "./writes";

const TABS = [
  { id: "requests", label: "Leave requests", icon: ClipboardList }, { id: "balance", label: "Leave balance", icon: Scale },
  { id: "checkins", label: "Check-ins", icon: AlarmClock }, { id: "regularizations", label: "Regularizations", icon: Wrench },
];
const range = (l: Pick<PortalLeave, "from" | "to">) => (l.to && l.to !== l.from ? `${l.from} to ${l.to}` : l.from);
const day = (iso?: string) => (iso ? iso.slice(0, 10) : "—");

export function LeaveView() {
  const { user, staffId, record, name, teaching, ready } = useStaffProfile();
  const uid = user?.id ?? "";
  const policy = useLeavePolicy();
  const toast = useToast();
  const [tab, setTab] = useState("requests");
  const liveCol = useCollection<PortalLeave>("staff_leaves", !!staffId, [["staffId", "==", staffId]] as const);
  // private copies of withdrawn requests: the rules give private `lm_*` collections to teacher accounts only
  const withdrawnCol = useCollection<PortalLeave>("lm_withdrawn", !!staffId, [["teacherId", "==", staffId]] as const);
  const regsCol = useCollection<PortalRegularization>("staff_regularizations", !!staffId, [["staffId", "==", staffId]] as const);
  const days = useMyDays();
  const live = useMemo(() => liveCol.rows.filter((l) => l.staffId === staffId), [liveCol.rows, staffId]);
  const leaves = useMemo(() => {
    const ids = new Set(live.map((l) => l.id));
    return byNewest([...live, ...withdrawnCol.rows.filter((w) => w.teacherId === staffId && !ids.has(w.id)).map((w) => ({ ...w, status: "Cancelled" }))]);
  }, [live, withdrawnCol.rows, staffId]);
  const regs = useMemo(() => byNewest(regsCol.rows.filter((r) => r.staffId === staffId)), [regsCol.rows, staffId]);
  const balance = useMemo(() => balanceOf(policy.types, live, staffId), [policy.types, live, staffId]);
  const today = todayIso();

  // ---- apply ----
  const [apply, setApply] = useState(false);
  const [draft, setDraft] = useState<LeaveDraft>(() => emptyLeaveDraft("", today));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const openApply = () => { setDraft(emptyLeaveDraft(policy.types[0]?.type ?? "", today)); setErrors({}); setApply(true); };
  const set = (k: keyof LeaveDraft, v: string) => { setDraft((d) => ({ ...d, [k]: v })); setErrors((e) => { const { [k]: _k, ...rest } = e; void _k; return rest; }); };
  const submit = async () => {
    const e = validateLeave(draft, policy.types, live, staffId);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const id = newLeaveId();
    const docBody = leaveDoc(id, draft, staffId, uid);
    try {
      await setPortalDoc("staff_leaves", id, docBody);
      // the admin Approvals inbox row (people/leaves.ts mirrorRow): same id convention, so the admin web never duplicates it
      const staffRef = record ? { id: record.id, name: record.name || name, department: record.department ?? "Staff" } : undefined;
      const mirror = mirrorRow({ id, staffId, type: docBody.type, from: docBody.from, to: docBody.to, days: docBody.days, reason: docBody.reason, status: "Pending", createdAt: docBody.createdAt }, staffRef);
      await setPortalDoc("approvals", mirror.id, { ...mirror, updatedAt: isoNow(), updatedBy: uid });
      toast("Leave application submitted for approval");
      setApply(false);
    } catch { toast("Could not submit the leave request", "error"); }
    finally { setBusy(false); }
  };

  // ---- withdraw ----
  const [withdraw, setWithdraw] = useState<PortalLeave | null>(null);
  const confirmWithdraw = async () => {
    if (!withdraw) return;
    setBusy(true);
    try {
      await setPortalDoc("lm_withdrawn", withdraw.id, withdrawnDoc(withdraw, staffId, uid));
      await deletePortalDoc("staff_leaves", withdraw.id);
      toast("Leave request withdrawn");
      setWithdraw(null);
    } catch { toast("Could not withdraw the request", "error"); }
    finally { setBusy(false); }
  };

  // ---- regularization ----
  const [reg, setReg] = useState(false);
  const [regDraft, setRegDraft] = useState<RegDraft>(() => emptyRegDraft(today));
  const [regErrors, setRegErrors] = useState<Record<string, string>>({});
  const openReg = () => { setRegDraft(emptyRegDraft(today)); setRegErrors({}); setReg(true); };
  const setR = (k: keyof RegDraft, v: string) => { setRegDraft((d) => ({ ...d, [k]: v })); setRegErrors((e) => { const { [k]: _k, ...rest } = e; void _k; return rest; }); };
  const submitReg = async () => {
    const e = validateRegularization(regDraft, today);
    setRegErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try { const id = newRegId(); await setPortalDoc("staff_regularizations", id, regularizationDoc(id, regDraft, staffId, uid)); toast("Correction request sent"); setReg(false); }
    catch { toast("Could not send the correction request", "error"); }
    finally { setBusy(false); }
  };

  const leaveColumns: Column<PortalLeave>[] = [
    { key: "type", header: "Type", sortValue: (l) => l.type, render: (l) => <span className="font-medium">{l.type || "Leave"}</span> },
    { key: "dates", header: "Dates", sortValue: (l) => l.from, render: (l) => range(l) },
    { key: "days", header: "Days", sortValue: (l) => Number(l.days) || 0, render: (l) => String(l.days ?? "—") },
    { key: "reason", header: "Reason", render: (l) => <span className="text-on-surface-variant">{l.reason}</span> },
    { key: "status", header: "Status", sortValue: (l) => l.status, render: (l) => <Badge tone={statusTone(l.status)}>{l.status}</Badge> },
    { key: "decision", header: "Decision", render: (l) => <span className="text-on-surface-variant">{l.decisionNote || (l.decidedAt ? day(l.decidedAt) : l.withdrawnAt ? `Withdrawn ${day(l.withdrawnAt)}` : "Awaiting the office")}</span> },
    { key: "act", header: "", render: (l) => l.status === "Pending" ? <Button size="sm" variant="ghost" onClick={() => setWithdraw(l)}>Withdraw</Button> : null },
  ];
  const dayColumns: Column<StaffDay>[] = [
    { key: "date", header: "Date", sortValue: (d) => d.date, render: (d) => <span className="font-medium">{d.date}</span> },
    { key: "in", header: "In", render: (d) => (d.in ? t12(d.in) : "—") },
    { key: "out", header: "Out", render: (d) => (d.out ? t12(d.out) : "—") },
    { key: "status", header: "Status", sortValue: (d) => d.status, render: (d) => <Badge tone={d.status === "Late" ? "warning" : d.status === "Leave" ? "info" : d.status === "Irregular" ? "danger" : "success"}>{d.status || "Present"}</Badge> },
    { key: "source", header: "Source", render: (d) => <span className="text-on-surface-variant">{d.source || "app"}</span> },
    { key: "note", header: "Note", render: (d) => <span className="text-on-surface-variant">{d.note || ""}</span> },
  ];
  const regColumns: Column<PortalRegularization>[] = [
    { key: "date", header: "Date", sortValue: (r) => r.date, render: (r) => <span className="font-medium">{r.date}</span> },
    { key: "type", header: "Punch", render: (r) => r.type },
    { key: "time", header: "Time", render: (r) => t12(r.time) },
    { key: "reason", header: "Reason", render: (r) => <span className="text-on-surface-variant">{r.reason}</span> },
    { key: "status", header: "Status", sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
    { key: "decision", header: "Decision", render: (r) => <span className="text-on-surface-variant">{r.decisionNote || (r.decidedAt ? day(r.decidedAt) : "Awaiting the office")}</span> },
  ];

  if (!ready) return <p className="text-on-surface-variant">Loading…</p>;
  if (!staffId) return <Surface className="p-6"><EmptyState title="No staff record" hint="Your login is not linked to a staff record. Contact your school administrator." /></Surface>;

  const pendingCount = live.filter((l) => l.status === "Pending").length;
  const daysLeft = balance.reduce((n, b) => n + b.left, 0);
  const daysTotal = balance.reduce((n, b) => n + b.total, 0);
  const lateDays = days.rows.filter((d) => d.status === "Late").length;
  const regsPending = regs.filter((r) => r.status === "Pending").length;
  const tabs = TABS.map((t) => (t.id === "requests" ? { ...t, count: pendingCount } : t));

  return (
    <div className="space-y-6">
      <PortalHeader title="Leave & check-in" icon={CalendarDays} tone="purple" eyebrow="My account" subtitle="Your leave requests, balance, daily check-ins and attendance corrections."
        actions={tab === "regularizations"
          ? <Button onClick={openReg} className="max-sm:w-full"><Wrench size={16} />Request correction</Button>
          : <Button onClick={openApply} className="max-sm:w-full"><CalendarPlus size={16} />Apply for leave</Button>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Requests pending" value={pendingCount} icon={Hourglass} tone={pendingCount ? "warning" : "neutral"} />
        <StatTile label="Leave days left" value={daysLeft} icon={CalendarCheck} tone="purple" sub={daysTotal ? `of ${daysTotal} this year` : undefined} />
        <StatTile label="Late check-ins" value={lateDays} icon={AlarmClock} tone={lateDays ? "danger" : "success"} sub={`${days.rows.length} day${days.rows.length === 1 ? "" : "s"} recorded`} />
        <StatTile label="Corrections pending" value={regsPending} icon={Wrench} tone={regsPending ? "brand" : "neutral"} />
      </div>

      <PortalTabs label="Leave sections" items={tabs} value={tab} onChange={setTab} />

      {tab === "requests" && <Surface className="overflow-hidden">
        <DataTable rows={leaves} columns={leaveColumns} searchText={(l) => `${l.type} ${l.reason} ${l.status}`}
          empty={<EmptyState title="No leave requests yet" hint="Apply for leave and the office will see it in their approvals queue." action={<Button onClick={openApply}>Apply for leave</Button>} />} />
      </Surface>}

      {tab === "balance" && (balance.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {balance.map((b) => {
            const pct = b.total ? (b.left / b.total) * 100 : 0;
            const tone = b.left === 0 ? "danger" : pct <= 25 ? "warning" : "purple";
            return (
              <Surface key={b.id} role="group" aria-label={b.name} className="flex items-center gap-4 p-5">
                <Ring value={pct} size={76} stroke={7} tone={tone} label={`${b.left} of ${b.total} days left`}>
                  <span className="text-lg font-extrabold leading-5 tabular-nums">{b.left}</span>
                  <span className="text-[10px] text-on-surface-variant">left</span>
                </Ring>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{b.name}</p>
                  <p className="truncate text-xs text-on-surface-variant">{b.type}</p>
                  <p className="mt-2 text-sm font-semibold">{b.left} <span className="font-normal text-on-surface-variant">of {b.total} days left</span></p>
                  <ProgressBar value={b.total ? (b.used / b.total) * 100 : 0} tone={b.left === 0 ? "danger" : "brand"} className="mt-1.5" />
                  <p className="mt-1 text-xs text-on-surface-variant">{b.used} day{b.used === 1 ? "" : "s"} used (approved leave)</p>
                </div>
              </Surface>
            );
          })}
        </div>
      ) : <Surface className="p-6"><EmptyState title="No leave policy yet" hint="The office has not set up leave types." /></Surface>)}

      {tab === "checkins" && <div className="grid items-start gap-5 lg:grid-cols-3">
        <CheckInCard />
        <Panel title="Check-in history" icon={History} subtitle={`${days.rows.length} day${days.rows.length === 1 ? "" : "s"}`} className="overflow-hidden lg:col-span-2" bodyClassName="p-0">
          <DataTable rows={[...days.rows].sort((a, b) => b.date.localeCompare(a.date))} columns={dayColumns} searchText={(d) => `${d.date} ${d.status}`}
            empty={<EmptyState title="No check-ins yet" hint="Your daily check-ins from the app or this portal appear here." />} />
        </Panel>
      </div>}

      {tab === "regularizations" && <div className="space-y-4">
        <Callout tone="brand" icon={Wrench} title="Missed or wrong punch?">Send a correction and the office regularizes your attendance for that day.</Callout>
        <Surface className="overflow-hidden">
          <DataTable rows={regs} columns={regColumns} searchText={(r) => `${r.date} ${r.type} ${r.reason} ${r.status}`}
            empty={<EmptyState title="No correction requests" hint="Missed or wrong punch? Ask the office to regularize it." action={<Button onClick={openReg}>Request correction</Button>} />} />
        </Surface>
      </div>}

      <Modal open={apply} onClose={() => setApply(false)} title="Apply for leave" subtitle="The office decides your request from their approvals queue."
        footer={<><Button variant="ghost" onClick={() => setApply(false)}>Cancel</Button><Button onClick={submit} disabled={busy}>Submit request</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Leave type" required error={errors.type} className="sm:col-span-2">
            <Select value={draft.type} onChange={(e) => set("type", e.target.value)}>
              {policy.types.map((t) => <option key={t.id} value={t.type}>{t.name}{balance.find((b) => b.id === t.id) ? ` · ${balance.find((b) => b.id === t.id)!.left} left` : ""}</option>)}
            </Select>
          </Field>
          <Field label="From" required error={errors.from}><Input type="date" value={draft.from} onChange={(e) => set("from", e.target.value)} /></Field>
          <Field label="To" required error={errors.to}><Input type="date" value={draft.to} onChange={(e) => set("to", e.target.value)} /></Field>
          <Field label="Reason" required error={errors.reason} hint="At least 10 characters" className="sm:col-span-2"><Textarea rows={3} maxLength={2000} value={draft.reason} onChange={(e) => set("reason", e.target.value)} placeholder="Briefly explain the reason for leave" /></Field>
          <Field label="Handover note" error={errors.note} hint={teaching ? "Who covers your classes, pending work, where to find things" : "Pending work and who to contact while you are away"} className="sm:col-span-2"><Textarea rows={2} maxLength={2000} value={draft.note} onChange={(e) => set("note", e.target.value)} /></Field>
        </div>
      </Modal>

      <Modal open={!!withdraw} onClose={() => setWithdraw(null)} title="Withdraw leave request" subtitle={withdraw ? `${withdraw.type || "Leave"} · ${range(withdraw)}` : ""}
        footer={<><Button variant="ghost" onClick={() => setWithdraw(null)}>Keep request</Button><Button variant="danger" onClick={confirmWithdraw} disabled={busy}>Withdraw</Button></>}>
        <p className="text-sm text-on-surface-variant">The request is removed from the office&apos;s approvals queue. A cancelled copy stays in your history.</p>
      </Modal>

      <Modal open={reg} onClose={() => setReg(false)} title="Request correction" subtitle="Ask the office to regularize a missed or wrong punch."
        footer={<><Button variant="ghost" onClick={() => setReg(false)}>Cancel</Button><Button onClick={submitReg} disabled={busy}>Send request</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" required error={regErrors.date}><Input type="date" value={regDraft.date} max={today} onChange={(e) => setR("date", e.target.value)} /></Field>
          <Field label="Punch" required error={regErrors.type}><Select value={regDraft.type} onChange={(e) => setR("type", e.target.value)}>{REG_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
          <Field label="Correct time" required error={regErrors.time} hint="HH:mm, 24-hour"><Input type="time" value={regDraft.time} onChange={(e) => setR("time", e.target.value)} /></Field>
          <Field label="Reason" required error={regErrors.reason}><Input value={regDraft.reason} onChange={(e) => setR("reason", e.target.value)} placeholder="Forgot to punch in" /></Field>
          <Field label="Note" className="sm:col-span-2"><Textarea rows={2} value={regDraft.note} onChange={(e) => setR("note", e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
