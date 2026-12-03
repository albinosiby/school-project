"use client";
import { useState } from "react";
import { LoadingSkeleton, Avatar, Badge, Button, Card, DataTable, EmptyState, Tabs, useToast, type Column } from "@/components/ui";
import { ReasonModal } from "@/features/dashboard/approvals-shared";
import { fmtDate } from "@/lib/format";
import { useCrewLeaveData } from "@/features/transport/crewLeaves";
import { CrewLeaveActions, ReplacementNote } from "@/features/transport/CrewLeaveDecision";
import { mergeLeaveRows, useStaffLeaves, type LeaveRow, type StaffLeave } from "./leaves";

type S = { id: string; name: string; department: string };
const tone = { Pending: "warning", Approved: "success", Rejected: "danger" } as const;

/**
 * Leave requests: staff_leaves from the teacher / staff apps (decisions mirrored into the Approvals queue) and transport crew
 * leave (tr_crew_leaves, contract 14.5) from the Driver app and the Staff app's bus helpers, decided exactly like Transport > Leaves.
 */
export function StaffLeavesPanel({ staff }: { staff: S[] }) {
  const toast = useToast();
  const { leaves, ready, decide } = useStaffLeaves();
  const crewData = useCrewLeaveData();
  const [tab, setTab] = useState("Pending");
  const [rejecting, setRejecting] = useState<StaffLeave | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = mergeLeaveRows(leaves, staff, crewData.leaves, crewData.crew, crewData.buses);
  const n = (st: string) => rows.filter((l) => l.status === st).length;
  const view = rows.filter((l) => tab === "all" || l.status === tab);
  const act = async (l: StaffLeave, st: "Approved" | "Rejected" | "Pending", note = "") => {
    setBusy(l.id);
    try { await decide(l, st, note); toast(st === "Pending" ? "Moved back to pending" : `Leave ${st.toLowerCase()}`); return true; }
    catch { toast("Could not save the decision", "error"); return false; } finally { setBusy(null); }
  };

  const cols: Column<LeaveRow>[] = [
    { key: "who", header: "Staff member", sortValue: (r) => r.who, render: (r) =>
      <div className="flex items-center gap-3"><Avatar name={r.who.replace(/^(Mr|Mrs|Ms|Dr)\.? /, "")} /><div><div className="font-semibold">{r.who}</div>
        <div className="t-caption flex flex-wrap items-center gap-1.5 text-outline">{r.kind === "transport" && <Badge tone="info">Transport</Badge>}{r.sub}</div></div></div> },
    { key: "type", header: "Type", sortValue: (r) => r.type, render: (r) => r.type },
    { key: "dates", header: "Dates", sortValue: (r) => r.from, render: (r) => <div>{r.from ? fmtDate(r.from) : "—"}{r.to && r.to !== r.from && <> – {fmtDate(r.to)}</>}{r.days != null && <div className="t-caption text-outline">{r.days} day{r.days === 1 ? "" : "s"}</div>}</div> },
    { key: "reason", header: "Reason", render: (r) => <span className="block max-w-[240px] text-sm text-on-surface-variant">{r.reason || "—"}</span> },
    { key: "status", header: "Status", sortValue: (r) => r.status, render: (r) => <div><Badge tone={tone[r.status] ?? "neutral"}>{r.status}</Badge>{r.decisionNote && <div className="t-caption mt-0.5 text-outline">{r.decisionNote}</div>}
      {r.kind === "transport" && <ReplacementNote leave={r.leave} data={crewData} />}</div> },
    { key: "act", header: "", className: "text-right", render: (r) => r.kind === "transport" ? <CrewLeaveActions leave={r.leave} data={crewData} /> : r.status === "Pending"
      ? <div className="flex justify-end gap-2"><Button size="sm" disabled={busy === r.leave.id} onClick={() => act(r.leave, "Approved")}>Approve</Button><Button size="sm" variant="outline" className="!text-error" disabled={busy === r.leave.id} onClick={() => setRejecting(r.leave)}>Reject</Button></div>
      : <Button size="sm" variant="ghost" disabled={busy === r.leave.id} onClick={() => act(r.leave, "Pending")}>Reopen</Button> },
  ];

  return (
    <Card className="pt-4">
      <div className="mb-3 flex flex-wrap items-center gap-3 px-5">
        <Tabs value={tab} onChange={setTab} items={[{ id: "Pending", label: "Pending", count: n("Pending") }, { id: "Approved", label: "Approved", count: n("Approved") }, { id: "Rejected", label: "Rejected", count: n("Rejected") }, { id: "all", label: "All", count: rows.length }]} />
        <p className="t-caption ml-auto text-outline">Pending requests also appear in the Approvals inbox. Transport leave is shared with Transport &gt; Leaves.</p>
      </div>
      {!ready || !crewData.ready ? <LoadingSkeleton variant="table" label="Loading leave requests…" className="px-5 pb-5 text-on-surface-variant" /> : <DataTable rows={view} columns={cols} pageSize={10} empty={<EmptyState title="No leave requests" hint="Requests raised by staff, drivers and bus helpers in the mobile apps show up here." />} />}
      <ReasonModal ids={rejecting ? [rejecting.id] : null} title="Reject leave request" onClose={() => setRejecting(null)} onSubmit={async (_ids, reason) => { if (rejecting) await act(rejecting, "Rejected", reason); }} />
    </Card>
  );
}
