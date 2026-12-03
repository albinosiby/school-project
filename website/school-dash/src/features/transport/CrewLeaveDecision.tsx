"use client";
// Crew leave decision UI shared by Transport > Leaves, Staff & HR > Leave requests and the Approvals inbox (contract 14.5,
// 14.12): approve with an optional replacement, reject with a reason, reopen, and assign / change / remove the replacement of
// an approved leave. Every write goes through crewLeaves.ts.
import { useState } from "react";
import { Button, Field, Modal, Select, Textarea, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { todayIso } from "@/features/ops/shared";
import { decisionNoteError } from "./logic";
import { coverCandidates, coverOf, leaveBusId } from "./crewLeaveLogic";
import { decideCrewLeave, saveCover, type CrewLeaveData } from "./crewLeaves";
import type { CrewLeave, LeaveStatus } from "./types";

const span = (l: CrewLeave) => `${fmtDate(l.from)}${l.to && l.to !== l.from ? ` – ${fmtDate(l.to)}` : ""}`;
const replacementLabel = (l: CrewLeave) => (l.role === "attendant" ? "Replacement helper" : "Replacement driver");

/** The replacement picker: eligible crew with their own bus or "Spare", and the warning when that bus loses them. */
export function ReplacementPicker({ leave, data, value, onChange, optional = true }: { leave: CrewLeave; data: CrewLeaveData; value: string; onChange: (v: string) => void; optional?: boolean }) {
  const options = coverCandidates(leave, data.crew, data.leaves, data.covers, data.buses);
  const chosen = options.find((o) => o.crew.id === value);
  const noBus = !leaveBusId(leave, data.crew);
  return (
    <Field label={`${replacementLabel(leave)}${optional ? " (optional)" : ""}`} error={chosen?.warning}
      hint={noBus ? "This crew member has no bus on record, so no replacement is needed." : options.length ? "Covers the bus for the leave dates; the bus goes back afterwards." : "No free crew member for these dates."}>
      <Select value={value} disabled={noBus} onChange={(e) => onChange(e.target.value)}>
        <option value="">{optional ? "No replacement" : "Choose a crew member"}</option>
        {options.map((o) => <option key={o.crew.id} value={o.crew.id}>{o.crew.name} · {o.current}</option>)}
      </Select>
    </Field>
  );
}

/** Approve (note + optional replacement) or reject (reason) one crew leave. */
export function CrewDecideModal({ leave, to, data, onClose, onDone }: { leave: CrewLeave; to: "Approved" | "Rejected"; data: CrewLeaveData; onClose: () => void; onDone?: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState(""); const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  const [cover, setCover] = useState(() => coverOf(data.covers, leave.id)?.coverCrewId ?? "");
  const approve = to === "Approved";
  const submit = async () => {
    const e = decisionNoteError(to, note); setErr(e); if (e) return;
    setSaving(true);
    try {
      await decideCrewLeave(leave, to, { note, coverCrewId: approve && cover ? cover : undefined, ctx: data });
      toast(`Leave ${to.toLowerCase()}`); onDone?.(); onClose();
    } catch { toast("Could not save the decision", "error"); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={approve ? "Approve leave" : "Reject leave"} subtitle={`${leave.name} · ${leave.type} · ${span(leave)}`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={approve ? "primary" : "danger"} disabled={saving} onClick={submit}>{approve ? "Approve" : "Reject"}</Button></>}>
      <div className="space-y-4">
        <Field label={approve ? "Note (optional)" : "Reason for rejection"} required={!approve} error={err}><Textarea value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder="Visible to the crew member in their app" autoFocus /></Field>
        {approve && <ReplacementPicker leave={leave} data={data} value={cover} onChange={setCover} />}
      </div>
    </Modal>
  );
}

/** Assign or change the replacement of an approved crew leave. */
export function CoverModal({ leave, data, onClose }: { leave: CrewLeave; data: CrewLeaveData; onClose: () => void }) {
  const toast = useToast();
  const current = coverOf(data.covers, leave.id);
  const [cover, setCover] = useState(current?.coverCrewId ?? ""); const [err, setErr] = useState(""); const [saving, setSaving] = useState(false);
  return (
    <Modal open onClose={onClose} title={current ? "Change replacement" : "Assign replacement"} subtitle={`${leave.name} · ${span(leave)}`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={saving} onClick={async () => {
        if (!cover) { setErr("Pick a replacement"); return; }
        setSaving(true);
        try { await saveCover(leave, cover, data); toast("Replacement saved"); onClose(); }
        catch { toast("Could not save the replacement", "error"); } finally { setSaving(false); }
      }}>Save</Button></>}>
      <ReplacementPicker leave={leave} data={data} value={cover} onChange={(v) => { setCover(v); setErr(""); }} optional={false} />
      {err && <p className="mt-2 text-xs text-error">{err}</p>}
    </Modal>
  );
}

/** "Replacement: Ravi" under a crew leave's status. */
export function ReplacementNote({ leave, data }: { leave: CrewLeave; data: Pick<CrewLeaveData, "covers"> }) {
  const c = leave.status === "Approved" ? coverOf(data.covers, leave.id) : undefined;
  return c ? <div className="t-caption mt-0.5 text-secondary">Replacement: {c.coverName}</div> : null;
}

/** The action cell of a crew leave row: Approve / Reject, Reopen, and the replacement actions of an approved leave. */
export function CrewLeaveActions({ leave, data }: { leave: CrewLeave; data: CrewLeaveData }) {
  const toast = useToast();
  const [deciding, setDeciding] = useState<"Approved" | "Rejected" | null>(null);
  const [covering, setCovering] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok: string, fail: string) => {
    setBusy(true);
    try { await fn(); toast(ok); } catch { toast(fail, "error"); } finally { setBusy(false); }
  };
  const reopen = () => run(() => decideCrewLeave(leave, "Pending" as LeaveStatus, { ctx: data }), "Moved back to pending", "Could not save the decision");
  const cover = coverOf(data.covers, leave.id);
  const canCover = leave.status === "Approved" && !!leaveBusId(leave, data.crew) && (leave.to || leave.from) >= todayIso();
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {leave.status === "Pending" ? <>
        <Button size="sm" disabled={busy} onClick={() => setDeciding("Approved")}>Approve</Button>
        <Button size="sm" variant="outline" className="!text-error" disabled={busy} onClick={() => setDeciding("Rejected")}>Reject</Button>
      </> : <>
        {canCover && <Button size="sm" variant="outline" disabled={busy} onClick={() => setCovering(true)}>{cover ? "Change replacement" : "Assign replacement"}</Button>}
        {canCover && cover && <Button size="sm" variant="ghost" className="!text-error" disabled={busy} onClick={() => run(() => saveCover(leave, "", data), "Replacement removed", "Could not remove the replacement")}>Remove replacement</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={reopen}>Reopen</Button>
      </>}
      {deciding && <CrewDecideModal leave={leave} to={deciding} data={data} onClose={() => setDeciding(null)} />}
      {covering && <CoverModal leave={leave} data={data} onClose={() => setCovering(false)} />}
    </div>
  );
}
