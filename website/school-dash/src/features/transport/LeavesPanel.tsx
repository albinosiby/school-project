"use client";
// Transport > Leaves: crew leave requests from the Driver app and the Staff app (tr_crew_leaves, contract 14.5). Decisions and
// the bus's replacement crew (tr_covers, 14.12) go through crewLeaves.ts, shared with Staff & HR and the Approvals inbox.
import { useState } from "react";
import { LoadingSkeleton, Avatar, Badge, Card, DataTable, EmptyState, Tabs, type Column } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { leaveDays } from "./logic";
import { CREW_ROLE_NAME, leaveBusLabel } from "./crewLeaveLogic";
import { useCrewLeaveData } from "./crewLeaves";
import { CrewLeaveActions, ReplacementNote } from "./CrewLeaveDecision";
import type { CrewLeave } from "./types";

const tone = { Pending: "warning", Approved: "success", Rejected: "danger" } as const;
const order: Record<string, number> = { Pending: 0, Approved: 1, Rejected: 2 };

export function LeavesPanel() {
  const data = useCrewLeaveData();
  const { leaves, crew, buses } = data;
  const [tab, setTab] = useState("Pending");
  const n = (st: string) => leaves.filter((l) => l.status === st).length;
  const view = leaves.filter((l) => tab === "all" || l.status === tab).sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || (b.from ?? "").localeCompare(a.from ?? ""));

  const cols: Column<CrewLeave>[] = [
    { key: "who", header: "Crew member", sortValue: (l) => l.name, render: (l) => { const c = crew.find((x) => x.id === l.crewId); const bus = leaveBusLabel(l, crew, buses);
      return <div className="flex items-center gap-3"><Avatar name={l.name || l.crewId} /><div><div className="font-semibold">{l.name || c?.name || l.crewId}</div><div className="t-caption text-outline">{CREW_ROLE_NAME[l.role] ?? l.role}{bus ? ` · ${bus}` : ""}</div></div></div>; } },
    { key: "type", header: "Type", sortValue: (l) => l.type, render: (l) => l.type },
    { key: "dates", header: "Dates", sortValue: (l) => l.from, render: (l) => <div>{l.from ? fmtDate(l.from) : "—"}{l.to && l.to !== l.from && <> – {fmtDate(l.to)}</>}{(() => { const d = l.days ?? leaveDays(l.from, l.to); return d ? <div className="t-caption text-outline">{d} day{d === 1 ? "" : "s"}</div> : null; })()}</div> },
    { key: "reason", header: "Reason", render: (l) => <span className="block max-w-[240px] text-sm text-on-surface-variant">{l.reason || "—"}</span> },
    { key: "status", header: "Status", sortValue: (l) => order[l.status] ?? 3, render: (l) => <div><Badge tone={tone[l.status] ?? "neutral"}>{l.status}</Badge>{l.decisionNote && <div className="t-caption mt-0.5 max-w-[200px] text-outline">{l.decisionNote}</div>}<ReplacementNote leave={l} data={data} /></div> },
    { key: "act", header: "", className: "text-right", render: (l) => <CrewLeaveActions leave={l} data={data} /> },
  ];

  return (
    <Card className="pt-4">
      <div className="mb-3 flex flex-wrap items-center gap-3 px-5">
        <Tabs value={tab} onChange={setTab} items={[{ id: "Pending", label: "Pending", count: n("Pending") }, { id: "Approved", label: "Approved", count: n("Approved") }, { id: "Rejected", label: "Rejected", count: n("Rejected") }, { id: "all", label: "All", count: leaves.length }]} />
        <p className="t-caption ml-auto text-outline">Approving a leave that covers today marks the crew member On leave. Pending requests also appear in Approvals and Staff &amp; HR.</p>
      </div>
      {!data.ready ? <LoadingSkeleton variant="table" label="Loading leave requests…" className="px-5 pb-5 text-on-surface-variant" /> : <DataTable rows={view} columns={cols} pageSize={10} empty={<EmptyState title="No leave requests" hint="Requests from drivers (Driver app) and bus helpers (Staff app) show up here." />} />}
    </Card>
  );
}
