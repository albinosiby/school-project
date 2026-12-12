"use client";
import { useMemo, useState } from "react";
import { BadgeCheck, Check, CheckCheck, CircleHelp, Clock, Inbox, RefreshCw, RotateCcw, Scale, Search, X } from "lucide-react";
import { Avatar, Badge, Button, Card, Field, Input, Modal, ProgressBar, Select, SlideOver, Tabs, Textarea, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/useNow";
import { useCollection } from "@/lib/useCollection";
import { DashHeader } from "./DashHeader";
import { KindIcon, KIND_LABEL, ReasonModal, useApprovalActions } from "./approvals-shared";
import { NOT_STORED } from "./requests";
import type { UnlockRequest } from "@/features/exams/entryLock";
import { CrewDecideModal } from "@/features/transport/CrewLeaveDecision";
import { CREW_SOURCE } from "@/features/transport/crewLeaveLogic";
import type { CrewLeave } from "@/features/transport/types";
import { errMsg, fmtSubmitted, KIND_ORDER, MONTHS, type Approval, type Notif, nowLocal } from "./data";

import { avg, fmtHrs, inboxOrder, turnaround, waitedText } from "./logic";

type Me = { id: string; name: string; title?: string };
const PAGE = 10;

export function ApprovalsView() {
  const { rows, approve, reject, reopen, update, crew, crewLeaveOf, unlockOf, approveUnlock } = useApprovalActions();
  // a transport crew leave is approved in its own dialog (optional replacement driver / helper, contract 14.12)
  const [crewApprove, setCrewApprove] = useState<CrewLeave | null>(null);
  // a marks-entry unlock request asks how long the paper stays open for that teacher (contract 20.1)
  const [unlockApprove, setUnlockApprove] = useState<{ row: Approval; req: UnlockRequest } | null>(null);
  const authorize = (id: string) => {
    const l = crewLeaveOf(id);
    if (l) { setCrewApprove(l); return; }
    const u = unlockOf(id);
    const row = rows.find((x) => x.id === id);
    if (u && row) { setUnlockApprove({ row, req: u }); return; }
    void approve([id]);
  };
  const { rows: me } = useCollection<Me>("me");
  const { create: notify } = useCollection<Notif>("notifications");
  const toast = useToast();
  const [tab, setTab] = useState("all");
  const [status, setStatus] = useState("pending");
  const [urgency, setUrgency] = useState("all");
  const [dept, setDept] = useState("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const now = useNow();
  const [sel, setSel] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<string[] | null>(null);
  const [clar, setClar] = useState<string[] | null>(null);
  const [clarMsg, setClarMsg] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const [clarBusy, setClarBusy] = useState(false);

  const pending = rows.filter((r) => r.status === "pending");
  const decided = rows.filter((r) => r.status !== "pending");
  const urgencies = [...new Set(rows.map((r) => r.urgency))];
  const depts = [...new Set(rows.map((r) => r.dept))];
  const view = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return inboxOrder(rows.filter((r) => (tab === "all" || r.kind === tab) && (status === "all" || r.status === status) && (urgency === "all" || r.urgency === urgency) && (dept === "all" || r.dept === dept)
      && words.every((w) => `${r.requester} ${r.ref} ${r.title} ${r.dept} ${r.detail}`.toLowerCase().includes(w))));
  }, [rows, tab, status, urgency, dept, q]);
  const page = view.slice(0, shown);
  const viewPending = view.filter((r) => r.status === "pending").map((r) => r.id);
  const allPicked = viewPending.length > 0 && viewPending.every((id) => sel.includes(id));
  const pick = (id: string) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const urgent = pending.filter((r) => r.tone === "danger" || r.tone === "warning");
  const oldest = inboxOrder(pending).sort((a, b) => String(a.submitted ?? "").localeCompare(String(b.submitted ?? "")))[0];
  const filtered = urgency !== "all" || dept !== "all" || tab !== "all" || q.trim() !== "";
  const selPending = sel.filter((id) => pending.some((p) => p.id === id));
  const detailRow = rows.find((r) => r.id === detail) ?? null;
  const tabs = [{ id: "all", label: "All Approvals", count: pending.length }, ...KIND_ORDER.map((k) => ({ id: k, label: KIND_LABEL[k], count: pending.filter((r) => r.kind === k).length }))];
  const kindsSel = [...new Set(selPending.map((id) => KIND_LABEL[rows.find((r) => r.id === id)!.kind]))].join(", ");

  const statusOf = (r: Approval) => r.status === "approved" ? <Badge tone="success">Authorized</Badge> : r.status === "rejected" ? <Badge tone="danger">Rejected</Badge> : <Badge tone={r.tone}>{r.urgency}</Badge>;
  const STATUSES = [{ id: "pending", label: "Pending", n: pending.length }, { id: "approved", label: "Authorized", n: rows.filter((r) => r.status === "approved").length },
    { id: "rejected", label: "Rejected", n: rows.filter((r) => r.status === "rejected").length }, { id: "all", label: "All", n: rows.length }];

  const resolved24 = rows.length ? Math.round((decided.length / rows.length) * 1000) / 10 : 0;
  const tat = (kind?: Approval["kind"]) => avg(decided.filter((r) => !kind || r.kind === kind).map(turnaround).filter((h): h is number => h !== null));
  const avgTat = tat();
  const month = (() => { const d = new Date(); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; })();

  return (
    <>
      <DashHeader active="approvals" />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div aria-label="Inbox summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([["Waiting for you", pending.length, pending.length ? "requests to decide" : "nothing to decide", "text-secondary"],
              ["Urgent", urgent.length, urgent.length ? "decide these first" : "none urgent", urgent.length ? "text-error" : ""],
              ["Longest waiting", oldest ? waitedText(oldest.submitted, now) || "—" : "—", oldest ? `${oldest.requester} · ${oldest.title}` : "no pending request", ""],
              ["Average turnaround", fmtHrs(avgTat), `${decided.length} decided`, ""]] as const).map(([label, value, sub, tone]) =>
              <div key={label} className="rounded-xl border border-outline-variant/60 bg-surface-container-lowest p-4"><p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">{label}</p>
                <p className={cn("mt-1 text-2xl font-bold", tone)}>{value}</p><p className="truncate text-xs text-on-surface-variant">{sub}</p></div>)}
          </div>

          <Tabs items={tabs} value={tab} onChange={(t) => { setTab(t); setSel([]); setShown(PAGE); }} />

          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Status" className="flex rounded-lg border border-outline-variant p-0.5">{STATUSES.map((x) =>
                <button key={x.id} type="button" aria-pressed={status === x.id} onClick={() => { setStatus(x.id); setSel([]); setShown(PAGE); }}
                  className={cn("cursor-pointer rounded-md px-3 py-1.5 text-sm", status === x.id ? "bg-secondary font-semibold text-on-secondary" : "text-on-surface-variant hover:bg-surface-container-low")}>{x.label} <span className="text-xs opacity-80">{x.n}</span></button>)}</div>
              <label className="relative min-w-52 flex-1"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-outline" />
                <Input aria-label="Search requests" className="pl-9" placeholder="Search by name, reference or request…" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} /></label>
              {urgencies.length > 1 && <div className="w-40 shrink-0"><Select aria-label="Urgency" value={urgency} onChange={(e) => setUrgency(e.target.value)}><option value="all">All urgencies</option>{urgencies.map((u) => <option key={u}>{u}</option>)}</Select></div>}
              {depts.length > 1 && <div className="w-44 shrink-0"><Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}><option value="all">All departments</option>{depts.map((u) => <option key={u}>{u}</option>)}</Select></div>}
              {filtered && <Button variant="ghost" size="sm" aria-label="Reset filters" onClick={() => { setUrgency("all"); setDept("all"); setTab("all"); setQ(""); toast("Filters reset"); }}><RefreshCw size={14} />Reset</Button>}
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-outline-variant/50 pt-3 text-sm text-on-surface-variant">
              {viewPending.length > 0 ? <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-secondary" checked={allPicked}
                onChange={() => setSel(allPicked ? sel.filter((id) => !viewPending.includes(id)) : [...new Set([...sel, ...viewPending])])} />Select all pending ({viewPending.length})</label> : <span />}
              <span>Showing <b>{page.length}</b> of {view.length} request{view.length === 1 ? "" : "s"}</span>
            </div>
          </Card>

          {view.length === 0 && <div className="rounded-xl border border-dashed border-outline-variant p-10 text-center">
            <Inbox size={30} className="mx-auto text-outline" /><p className="mt-2 font-semibold">{status === "pending" && !filtered ? "Inbox clear" : "No request matches"}</p>
            <p className="mt-1 text-sm text-on-surface-variant">{status === "pending" && !filtered ? "Nothing is waiting for your decision." : "Change the status or the filters to see other requests."}</p></div>}

          <ul aria-label="Requests" className="space-y-3">{page.map((r) => { const isPending = r.status === "pending", picked = sel.includes(r.id), waited = waitedText(r.submitted, now); return (
            <li key={r.id} data-request={r.id} aria-label={`${r.requester}: ${r.title}`}
              className={cn("rounded-xl border bg-surface-container-lowest p-4 transition-shadow hover:shadow-md", picked ? "border-secondary ring-1 ring-secondary/40" : "border-outline-variant/60",
                isPending && r.tone === "danger" && "border-l-4 border-l-error", isPending && r.tone === "warning" && "border-l-4 border-l-warning")}>
              <div className="flex items-start gap-3">
                {isPending && <input type="checkbox" aria-label={`Select ${r.requester} ${r.ref}`} className="mt-2.5 size-4 shrink-0 accent-secondary" checked={picked} onChange={() => pick(r.id)} />}
                <Avatar name={r.requester} size={40} />
                <button type="button" aria-label={`Open ${r.title} from ${r.requester}`} onClick={() => setDetail(r.id)} className="min-w-0 flex-1 cursor-pointer text-left">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold">{r.requester}</span><span className="text-xs text-outline">{r.ref}</span>{r.dept && <span className="text-xs text-on-surface-variant">· {r.dept}</span>}</span>
                  <span className="mt-1 flex items-center gap-2 font-medium"><KindIcon kind={r.kind} />{r.title}</span>
                  <span className="mt-1 block text-sm text-on-surface-variant">{r.detail}</span>
                  {r.remark && r.remark !== "—" && <span className="mt-1 block truncate text-xs italic text-on-surface-variant">“{r.remark}”</span>}
                </button>
                <div className="flex shrink-0 flex-col items-end gap-1.5">{statusOf(r)}
                  {isPending ? waited && <span className="flex items-center gap-1 text-xs text-on-surface-variant"><Clock size={12} />waiting {waited}</span>
                    : <span className="text-xs text-on-surface-variant">{fmtSubmitted(r.decidedAt || r.submitted)}</span>}</div>
              </div>
              {r.clarification && isPending && <p className="mt-3 rounded-lg bg-warning-container/60 px-3 py-2 text-xs text-warning"><b>Clarification requested:</b> {r.clarification}</p>}
              {r.status === "rejected" && r.reason && <p className="mt-3 rounded-lg bg-error-container/60 px-3 py-2 text-xs"><b>Rejection reason:</b> {r.reason}</p>}
              <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-outline-variant/40 pt-3">
                {isPending ? <>
                  {(!r.source || (r.source !== CREW_SOURCE && !NOT_STORED.includes(r.source))) && (
                    <Button size="sm" variant="ghost" aria-label={`Ask ${r.requester} for clarification`} onClick={() => { setClar([r.id]); setClarMsg(""); }}><CircleHelp size={14} />Ask</Button>
                  )}
                  <Button size="sm" variant="outline" className="!text-error" onClick={() => setRejecting([r.id])}><X size={14} />Reject</Button>
                  <Button size="sm" onClick={() => authorize(r.id)}><Check size={14} />Authorize</Button>
                </> : <Button size="sm" variant="ghost" onClick={() => reopen(r.id)}><RotateCcw size={14} />Reopen</Button>}
              </div>
            </li>); })}</ul>
          {view.length > page.length && <div className="text-center"><Button variant="outline" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, view.length - page.length)} more</Button></div>}

          {selPending.length > 0 && (
            <div className="sticky bottom-4 z-10 rounded-xl border border-secondary/30 bg-info-container p-4 shadow-lg">
              <div className="flex flex-wrap items-center gap-3"><span className="grid size-9 place-items-center rounded bg-secondary font-bold text-on-secondary">{selPending.length}</span>
                <div className="min-w-0 flex-1"><p className="font-semibold">{selPending.length} request{selPending.length > 1 ? "s" : ""} selected across {kindsSel}</p><p className="text-xs text-secondary">One decision is applied to every selected request and recorded for each</p></div>
                <Button variant="ghost" size="sm" onClick={() => setSel([])}>Clear</Button>
                <Button variant="outline" onClick={() => { setClar(selPending); setClarMsg(""); }}><CircleHelp size={14} />Request Clarification</Button>
                <Button variant="outline" className="!text-error" onClick={() => setRejecting(selPending)}><X size={14} />Batch Reject</Button>
                <Button onClick={async () => { await approve(selPending); setSel([]); }}><CheckCheck size={14} />Batch Approve ({selPending.length} Requests)</Button></div>
            </div>)}
        </div>

        <aside className="space-y-5">
          <Card className="p-5"><div className="flex items-center justify-between"><p className="t-label-caps !text-[11px] text-on-surface-variant"><BadgeCheck size={14} className="mr-1 inline text-secondary" />Signatory Authority</p><Badge>DSC not connected</Badge></div>
            <div className="mt-4 flex items-center gap-3"><Avatar name={me[0]?.name ?? "—"} size={48} /><div><p className="font-semibold">{me[0]?.name ?? "—"}</p><p className="text-sm text-on-surface-variant">{me[0]?.title || "Head of Institution"}</p></div></div>
            <p className="mt-4 border-t border-outline-variant/60 pt-3 text-xs text-outline">Decisions are recorded against your account. Digital signature (DSC) signing is not set up yet.</p></Card>
          <Card className="p-5"><div className="flex items-center justify-between"><p className="t-label-caps !text-[11px] text-on-surface-variant"><Scale size={14} className="mr-1 inline text-secondary" />SLA & Compliance Target</p><span className="text-xs font-semibold text-secondary">{month}</span></div>
            <div className="mt-3 grid grid-cols-2 gap-3"><div className="rounded-lg bg-surface-container-low p-3"><p className="text-xs text-on-surface-variant">Resolved this queue</p><p className="mt-1 text-2xl font-bold">{resolved24}%</p><ProgressBar value={resolved24} tone="success" className="mt-2 !h-1.5" /></div>
              <div className="rounded-lg bg-surface-container-low p-3"><p className="text-xs text-on-surface-variant">Avg Turnaround</p><p className="mt-1 text-2xl font-bold">{fmtHrs(avgTat)}</p><p className="mt-2 text-[11px] text-outline">{decided.length} decided</p></div></div>
            <ul className="mt-4 space-y-1.5 text-sm">{([["Gate Passes SLA", "pass", 0.25, "< 15m"], ["Marks Unlock Window", "marks", 6, "< 6h"]] as const).map(([a, k, target, label]) => { const h = tat(k); return (
              <li key={a} className="flex justify-between gap-2"><span>{a}</span><span><b>{fmtHrs(h)}</b> <span className={`text-xs ${h === null ? "text-outline" : h <= target ? "text-success" : "text-error"}`}>(Target {label})</span></span></li>); })}</ul></Card>
        </aside>
      </div>

      {crewApprove && <CrewDecideModal leave={crewApprove} to="Approved" data={crew} onClose={() => setCrewApprove(null)} />}
      {unlockApprove && <UnlockApproveModal row={unlockApprove.row} req={unlockApprove.req} onApprove={approveUnlock} onClose={() => setUnlockApprove(null)} />}
      <ReasonModal ids={rejecting} title={rejecting && rejecting.length > 1 ? "Batch reject requests" : "Reject request"} onClose={() => setRejecting(null)} onSubmit={async (ids, reason) => { await reject(ids, reason); setSel([]); }} />
      <Modal open={!!clar} onClose={() => setClar(null)} title="Request clarification" subtitle={clar ? `${clar.length} request${clar.length > 1 ? "s" : ""} — requesters are notified` : undefined}
        footer={<><Button variant="outline" onClick={() => setClar(null)}>Cancel</Button><Button disabled={clarMsg.trim().length < 5 || clarBusy} onClick={async () => {
          if (!clar) return;
          setClarBusy(true);
          try {
            await Promise.all(clar.map((id) => update(id, { clarification: clarMsg.trim() })));
            await notify({ category: "approvals", title: "Clarification requested", body: `Principal asked for details on ${clar.length} request(s): “${clarMsg.trim()}”`, createdAt: nowLocal(), read: false, href: "/approvals" } as never);
            toast("Clarification request sent"); setClar(null); setSel([]);
          } catch (e) { toast(errMsg(e, "Could not send"), "error"); } finally { setClarBusy(false); }
        }}>{clarBusy ? "Sending…" : "Send request"}</Button></>}>
        <Field label="Message to requester(s)" required hint="At least 5 characters"><Textarea value={clarMsg} onChange={(e) => setClarMsg(e.target.value)} autoFocus /></Field></Modal>

      <SlideOver open={!!detailRow} onClose={() => setDetail(null)} title={detailRow?.title ?? ""} subtitle={detailRow ? `${detailRow.requester} · ${detailRow.ref}` : undefined}
        footer={detailRow ? (detailRow.status === "pending" ? <><Button variant="outline" className="!text-error" onClick={() => { setRejecting([detailRow.id]); }}>Reject</Button><Button onClick={() => authorize(detailRow.id)}>Authorize</Button></> : <Button variant="outline" onClick={() => reopen(detailRow.id)}>Move back to pending</Button>) : undefined}>
        {detailRow && <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge tone={detailRow.status === "approved" ? "success" : detailRow.status === "rejected" ? "danger" : "warning"}>{detailRow.status === "approved" ? "Authorized" : detailRow.status === "rejected" ? "Rejected" : "Pending"}</Badge><Badge tone={detailRow.tone}>{detailRow.urgency}</Badge><Badge>{detailRow.dept}</Badge></div>
          {[["Scope & impact", detailRow.detail], ["Remarks & justification", detailRow.remark], ["Submitted", fmtSubmitted(detailRow.submitted)]].map(([k, v]) => <div key={k}><p className="text-xs font-semibold text-on-surface-variant">{k}</p><p className="mt-1">{v}</p></div>)}
          {detailRow.clarification && <div className="rounded-lg bg-warning-container p-3 text-sm"><b>Clarification requested:</b> {detailRow.clarification}</div>}
          {detailRow.status === "rejected" && <div className="rounded-lg bg-error-container p-3 text-sm"><b>Rejection reason:</b> {detailRow.reason}</div>}
          <div><p className="text-xs font-semibold text-on-surface-variant">Routing</p><ol className="mt-2 space-y-2 text-sm"><li>✓ Submitted by {detailRow.requester}</li><li>✓ Endorsement: {detailRow.urgency}</li><li>{detailRow.status === "pending" ? "○ Awaiting Principal authorization" : `✓ Principal ${detailRow.status === "approved" ? "authorized" : "rejected"}`}</li></ol></div>
        </div>}
      </SlideOver>
    </>
  );
}

function UnlockApproveModal({ row, req, onApprove, onClose }: {
  row: Approval; req: UnlockRequest; onApprove: (u: UnlockRequest, hours: number, note: string) => Promise<boolean>; onClose: () => void;
}) {
  const [hours, setHours] = useState(48);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Unlock marks entry" subtitle={`${row.requester} · ${req.subject || "Paper"}${req.classLabel ? ` · Class ${req.classLabel}` : ""}`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={async () => {
        setBusy(true);
        const ok = await onApprove(req, hours, note.trim());
        setBusy(false);
        if (ok) onClose();
      }}>{busy ? "Unlocking…" : "Unlock"}</Button></>}>
      <div className="space-y-4">
        <Field label="Open marks entry for">
          <Select value={String(hours)} onChange={(e) => setHours(Number(e.target.value))}>
            <option value="12">12 hours</option>
            <option value="24">24 hours (1 day)</option>
            <option value="48">48 hours (2 days)</option>
            <option value="72">72 hours (3 days)</option>
            <option value="168">7 days</option>
          </Select>
        </Field>
        <Field label="Note (optional)">
          <Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Visible to the teacher in their app" />
        </Field>
      </div>
    </Modal>
  );
}
