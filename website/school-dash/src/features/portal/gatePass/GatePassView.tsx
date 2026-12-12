"use client";
// Staff portal › Gate pass (DATA_CONTRACT section 20.2): a teacher or office staff member asks to leave campus during
// school hours. Visible only when school/school.gatePass is true. Writes gate_passes/{id} directly.
import { useMemo, useState } from "react";
import { DoorOpen, Hourglass, CheckCircle2, Plus } from "lucide-react";
import { Badge, Button, DataTable, EmptyState, Field, Input, Modal, Textarea, useToast, type Column } from "@/components/ui";
import { PortalHeader, StatTile, Surface } from "@/components/portal/kit";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { clock12, type GatePass } from "@/features/dashboard/requests";
import { statusTone } from "../leave/logic";
import { deletePortalDoc, setPortalDoc } from "../leave/writes";
import { isoNow, todayIso } from "../shared";

type Draft = { date: string; time: string; returnTime: string; reason: string };
const TIME_RE = /^[0-2][0-9]:[0-5][0-9]$/;
const emptyDraft = (today: string): Draft => ({ date: today, time: "13:00", returnTime: "", reason: "" });

export function GatePassView() {
  const { user, staffId, record, name, ready } = useStaffProfile();
  const uid = user?.id ?? "";
  const toast = useToast();
  const schoolCol = useCollection<{ id: string; gatePass?: boolean }>("school");
  const enabled = !!schoolCol.rows.find((s) => s.id === "school")?.gatePass;
  const passesCol = useCollection<GatePass>("gate_passes", enabled && !!staffId, [["staffId", "==", staffId]] as const);
  const passes = useMemo(
    () => passesCol.rows.filter((p) => p.staffId === staffId).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")),
    [passesCol.rows, staffId],
  );
  const today = todayIso();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GatePass | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(today));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [withdraw, setWithdraw] = useState<GatePass | null>(null);
  const [busy, setBusy] = useState(false);

  const openNew = () => { setEditing(null); setDraft(emptyDraft(today)); setErrors({}); setOpen(true); };
  const openEdit = (p: GatePass) => {
    setEditing(p);
    setDraft({ date: p.date, time: p.time, returnTime: p.returnTime ?? "", reason: p.reason });
    setErrors({});
    setOpen(true);
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) e.date = "Choose a valid date";
    if (!TIME_RE.test(draft.time)) e.time = "Choose a valid leaving time";
    if (draft.returnTime.trim() && !TIME_RE.test(draft.returnTime.trim())) e.returnTime = "Choose a valid return time";
    else if (draft.returnTime.trim() && TIME_RE.test(draft.time) && draft.returnTime.trim() <= draft.time) e.returnTime = "Return time must be after leaving time";
    if (draft.reason.trim().length < 3) e.reason = "Enter at least 3 characters";
    return e;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const now = isoNow();
    const id = editing?.id ?? `gp_${Date.now().toString(36)}`;
    const body = {
      id,
      kind: "staff" as const,
      staffId,
      teacherId: staffId,
      name: (record?.name || name || staffId).slice(0, 160),
      date: draft.date,
      time: draft.time,
      returnTime: draft.returnTime.trim(),
      reason: draft.reason.trim(),
      status: "Pending" as const,
      at: editing?.at ?? now,
      updatedAt: now,
      updatedBy: uid,
    };
    try {
      await setPortalDoc("gate_passes", id, body);
      toast(editing ? "Gate pass updated" : "Gate pass request sent");
      setOpen(false);
    } catch {
      toast("Could not save gate pass request", "error");
    } finally {
      setBusy(false);
    }
  };

  const confirmWithdraw = async () => {
    if (!withdraw) return;
    setBusy(true);
    try {
      await deletePortalDoc("gate_passes", withdraw.id);
      toast("Gate pass request withdrawn");
      setWithdraw(null);
    } catch {
      toast("Could not withdraw gate pass request", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!ready || !schoolCol.ready) return <p className="text-on-surface-variant">Loading…</p>;
  if (!staffId) return <Surface className="p-6"><EmptyState title="No staff record" hint="Your login is not linked to a staff record. Contact your school administrator." /></Surface>;
  if (!enabled) return <Surface className="p-6"><EmptyState title="Gate passes are turned off" hint="The school office has not enabled gate pass requests in Settings." /></Surface>;

  const pendingCount = passes.filter((p) => p.status === "Pending").length;
  const approvedCount = passes.filter((p) => p.status === "Approved").length;

  const columns: Column<GatePass>[] = [
    { key: "date", header: "Date", sortValue: (p) => p.date, render: (p) => <span className="font-medium">{p.date}</span> },
    { key: "time", header: "Time", render: (p) => `${clock12(p.time)}${p.returnTime ? ` – ${clock12(p.returnTime)}` : " (not returning)"}` },
    { key: "reason", header: "Reason", render: (p) => <span className="text-on-surface-variant">{p.reason}</span> },
    { key: "status", header: "Status", sortValue: (p) => p.status, render: (p) => <Badge tone={statusTone(p.status)}>{p.status}</Badge> },
    { key: "decision", header: "Decision", render: (p) => <span className="text-on-surface-variant">{p.decisionNote || (p.decidedAt ? p.decidedAt.slice(0, 10) : "Awaiting the office")}</span> },
    {
      key: "act", header: "", render: (p) => p.status === "Pending" ? (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => openEdit(p)}>Edit</Button>
          <Button size="sm" variant="ghost" onClick={() => setWithdraw(p)}>Withdraw</Button>
        </div>
      ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PortalHeader title="Gate pass" icon={DoorOpen} tone="brand" eyebrow="My account"
        subtitle="Request permission to leave the campus during school hours."
        actions={<Button onClick={openNew} className="max-sm:w-full"><Plus size={16} />Request gate pass</Button>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile label="Requests pending" value={pendingCount} icon={Hourglass} tone={pendingCount ? "warning" : "neutral"} />
        <StatTile label="Approved passes" value={approvedCount} icon={CheckCircle2} tone="success" />
        <StatTile label="Total requests" value={passes.length} icon={DoorOpen} tone="brand" />
      </div>

      <Surface className="overflow-hidden">
        <DataTable rows={passes} columns={columns} searchText={(p) => `${p.date} ${p.reason} ${p.status}`}
          empty={<EmptyState title="No gate pass requests yet" hint="Need to step out during school hours? Request a gate pass for approval." action={<Button onClick={openNew}>Request gate pass</Button>} />} />
      </Surface>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit gate pass" : "Request gate pass"}
        subtitle="The principal decides gate pass requests from Approvals."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={submit} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Send request"}</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" required error={errors.date} className="sm:col-span-2">
            <Input type="date" value={draft.date} onChange={(e) => { setDraft({ ...draft, date: e.target.value }); setErrors({ ...errors, date: "" }); }} />
          </Field>
          <Field label="Leaving time" required error={errors.time}>
            <Input type="time" value={draft.time} onChange={(e) => { setDraft({ ...draft, time: e.target.value }); setErrors({ ...errors, time: "" }); }} />
          </Field>
          <Field label="Returning time (optional)" error={errors.returnTime}>
            <Input type="time" value={draft.returnTime} onChange={(e) => { setDraft({ ...draft, returnTime: e.target.value }); setErrors({ ...errors, returnTime: "" }); }} />
          </Field>
          <Field label="Reason" required error={errors.reason} hint="3 to 500 characters" className="sm:col-span-2">
            <Textarea rows={3} maxLength={500} value={draft.reason} onChange={(e) => { setDraft({ ...draft, reason: e.target.value }); setErrors({ ...errors, reason: "" }); }} placeholder="Briefly explain why you need to leave campus" />
          </Field>
        </div>
      </Modal>

      <Modal open={!!withdraw} onClose={() => setWithdraw(null)} title="Withdraw gate pass" subtitle={withdraw ? `${withdraw.date} · ${clock12(withdraw.time)}` : ""}
        footer={<><Button variant="ghost" onClick={() => setWithdraw(null)}>Keep request</Button><Button variant="danger" onClick={confirmWithdraw} disabled={busy}>Withdraw</Button></>}>
        <p className="text-sm text-on-surface-variant">This request will be removed from the approvals queue.</p>
      </Modal>
    </div>
  );
}
