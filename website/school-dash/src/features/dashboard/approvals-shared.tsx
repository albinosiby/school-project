"use client";
import { useMemo, useState } from "react";
import { AlarmClock, Asterisk, CalendarClock, ClipboardList, Lock } from "lucide-react";
import { Button, Field, Modal, Textarea, useToast } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { auth } from "@/lib/firebase";
import { examAction } from "@/features/exams/examService";
import type { UnlockRequest } from "@/features/exams/entryLock";
import { toLeaveStatus, useStaffLeaves, type StaffLeave } from "../people/leaves";
import { useRegularizations } from "../people/checkins";
import { errMsg, useApprovals, nowLocal, KIND_LABEL, type Approval } from "./data";
import { leaveDecisionPatch, pendingOnly, withCrewLeaves } from "./logic";
import { GATE_SOURCE, NOT_STORED, UNLOCK_SOURCE, gateApprovalRow, requestDecisionPatch, unlockApprovalRow, type GatePass } from "./requests";
import { decideCrewLeave, useCrewLeaveData } from "@/features/transport/crewLeaves";
import { CREW_SOURCE } from "@/features/transport/crewLeaveLogic";

export const KIND_ICON = { leave: CalendarClock, attendance: AlarmClock, marks: Lock, pass: Asterisk } as const;
export const KindIcon = ({ kind, size = 16 }: { kind: Approval["kind"]; size?: number }) => {
  const I = KIND_ICON[kind] ?? ClipboardList;
  return <I size={size} className="shrink-0 text-secondary" aria-hidden />;
};
export { KIND_LABEL };

/** The inbox rows: stored approvals plus transport crew leave read from tr_crew_leaves (withCrewLeaves). */
export function useApprovalRows() {
  const approvals = useApprovals();
  const crew = useCrewLeaveData();
  // read from their own collections, never stored as approvals (DATA_CONTRACT section 20)
  const unlocks = useCollection<UnlockRequest>(UNLOCK_SOURCE);
  const passes = useCollection<GatePass>(GATE_SOURCE);
  const staff = useCollection<{ id: string; name?: string; department?: string }>("staff");
  const { date: today } = useSchoolClock();
  const rows = useMemo(() => [
    ...withCrewLeaves(approvals.rows.filter((a) => !NOT_STORED.includes(a.source ?? "") && a.kind in KIND_LABEL), crew.leaves, crew.crew, crew.buses),
    ...unlocks.rows.map((r) => unlockApprovalRow(r, staff.rows)),
    ...passes.rows.map((p) => gateApprovalRow(p, staff.rows, today)),
  ], [approvals.rows, crew.leaves, crew.crew, crew.buses, unlocks.rows, passes.rows, staff.rows, today]);
  return { rows, update: approvals.update, crew, unlocks, passes };
}

export function useApprovalActions() {
  const { rows, update: updateMirror, crew, unlocks, passes } = useApprovalRows();
  /** the unlock request behind an inbox row: approving it asks for how long marks entry opens */
  const unlockOf = (id: string) => { const r = rows.find((x) => x.id === id); return r?.source === UNLOCK_SOURCE ? unlocks.rows.find((u) => u.id === r.sourceId) : undefined; };
  /** opens marks entry of the paper for that teacher (the server writes the paper and the request together) */
  const grantUnlock = (u: UnlockRequest, hours = 48, note = "") => examAction(u.cycleId, "entryUnlock", { unlockId: u.id, hours, note });
  /** the crew leave behind an inbox row (rows with source tr_crew_leaves are not stored) */
  const crewLeaveOf = (id: string) => { const r = rows.find((x) => x.id === id); return r?.source === CREW_SOURCE ? crew.leaves.find((l) => l.id === r.sourceId) : undefined; };
  /** a crew leave row has no approvals doc: its decision is the leave itself, and it carries no clarification field */
  const update = async (id: string, patch: Partial<Approval>) => { const source = rows.find((x) => x.id === id)?.source ?? ""; if (source === CREW_SOURCE || NOT_STORED.includes(source)) return; await updateMirror(id, patch); };
  const { rows: leaveRows, update: updateLeave } = useCollection<StaffLeave>("staff_leaves");
  useStaffLeaves(); // keeps the leave mirror rows in the queue
  const regs = useRegularizations(); // and the regularization mirror rows
  const toast = useToast();
  /**
   * Mirror rows decide the record they stand for (contract 9): the staff leave (Approved / Rejected + decidedBy / decidedAt)
   * or the regularization. The source is written FIRST, so a refused write (rules, offline) leaves the approval pending
   * instead of showing a decision the teacher never gets. A leave the teacher has since withdrawn (deleted) is skipped.
   */
  const syncSource = async (id: string, status: Approval["status"], note = "") => {
    const r = rows.find((x) => x.id === id);
    // transport crew leave: the shared decision of Transport > Leaves (crew status, replacement, decision fields)
    if (r?.source === CREW_SOURCE) {
      const l = crewLeaveOf(id);
      if (l) await decideCrewLeave(l, toLeaveStatus(status), { note, ctx: crew });
      return;
    }
    const uid = auth.currentUser?.uid ?? "";
    if (r?.source === UNLOCK_SOURCE) {
      const u = unlockOf(id);
      if (!u) return;
      if (status === "approved") await grantUnlock(u, 48, note);
      // an approval is taken back by the server too: it removes the teacher's unlock from the paper
      else if (status === "pending" && u.status === "Approved") await examAction(u.cycleId, "entryUnlock", { unlockId: u.id, grant: false });
      else await unlocks.update(u.id, requestDecisionPatch(status, uid, note) as never);
      return;
    }
    if (r?.source === GATE_SOURCE) {
      if (r.sourceId && passes.rows.some((p) => p.id === r.sourceId)) await passes.update(r.sourceId, requestDecisionPatch(status, uid, note) as never);
      return;
    }
    if (r?.source === "staff_regularizations" && r.sourceId) {
      const reg = regs.regs.rows.find((x) => x.id === r.sourceId);
      if (reg) await regs.decide(reg, toLeaveStatus(status), note, { mirror: false });
      return;
    }
    if (r?.source !== "staff_leaves" || !r.sourceId) return;
    if (!leaveRows.some((l) => l.id === r.sourceId)) return;
    await updateLeave(r.sourceId, leaveDecisionPatch(status, auth.currentUser?.uid ?? "", note) as never);
  };
  /** run a decision over pending rows; failures (e.g. permission-denied) surface as an error toast */
  const decide = async (ids: string[], status: "approved" | "rejected", reason = "") => {
    const targets = pendingOnly(rows, ids);
    if (!targets.length) return true;
    const at = nowLocal();
    const res = await Promise.allSettled(targets.map(async (id) => { await syncSource(id, status, reason); await update(id, { status, decidedAt: at, reason }); }));
    const ok = res.filter((r) => r.status === "fulfilled").length, failed = res.find((r): r is PromiseRejectedResult => r.status === "rejected");
    const verb = status === "approved" ? "approved" : "rejected";
    if (ok) toast(ok === 1 ? `Request ${verb}` : `${ok} requests ${verb}`);
    if (failed) toast(errMsg(failed.reason, `${res.length - ok} request${res.length - ok > 1 ? "s" : ""} could not be ${verb}`), "error");
    return !failed;
  };
  const approve = (ids: string[]) => decide(ids, "approved");
  /** throws when any rejection failed, so ReasonModal stays open with the typed reason */
  const reject = async (ids: string[], reason: string) => { if (!(await decide(ids, "rejected", reason))) throw Object.assign(new Error("Some requests could not be rejected — your reason is kept, try again."), { toasted: true }); };
  const reopen = async (id: string) => {
    try { await syncSource(id, "pending"); await update(id, { status: "pending", reason: "", decidedAt: "" }); toast("Request moved back to pending"); }
    catch (e) { toast(errMsg(e, "Could not reopen"), "error"); }
  };
  /** approve one unlock request for the chosen number of hours */
  const approveUnlock = async (u: UnlockRequest, hours: number, note: string) => {
    try { await grantUnlock(u, hours, note); toast("Marks entry unlocked for the teacher"); return true; }
    catch (e) { toast(errMsg(e, "Could not unlock marks entry"), "error"); return false; }
  };
  return { rows, approve, reject, reopen, update, crew, crewLeaveOf, unlockOf, approveUnlock };
}

export function ReasonModal({ ids, title, label = "Reason for rejection", cta = "Reject", onClose, onSubmit }: {
  ids: string[] | null; title: string; label?: string; cta?: string; onClose: () => void; onSubmit: (ids: string[], reason: string) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const close = () => { setReason(""); setErr(""); onClose(); };
  return (
    <Modal open={!!ids} onClose={close} title={title} subtitle={ids ? `${ids.length} request${ids.length > 1 ? "s" : ""} selected` : undefined}
      footer={<><Button variant="outline" onClick={close}>Cancel</Button>
        <Button variant={cta === "Reject" ? "danger" : "primary"} disabled={busy} onClick={async () => {
          if (reason.trim().length < 5) { setErr("Please enter at least 5 characters."); return; }
          setBusy(true);
          try { await onSubmit(ids!, reason.trim()); close(); }
          catch (e) { const m = e instanceof Error && e.message ? e.message : "Could not save"; setErr(m); if (!(e as { toasted?: boolean })?.toasted) toast(m, "error"); }
          finally { setBusy(false); }
        }}>{busy ? "Saving…" : cta}</Button></>}>
      <Field label={label} required error={err}><Textarea value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} placeholder="Visible to the requester and recorded in the audit log" autoFocus /></Field>
    </Modal>
  );
}
