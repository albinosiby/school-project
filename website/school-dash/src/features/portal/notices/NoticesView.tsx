"use client";
// Notices (contract §2 /me/notices): published `com_notices` for staff, newest first, with the teacher app's private
// read / acknowledge state in `att_circulars/{noticeId}` (store_adapters.dart CircularsAdapter). Every staff role uses it.
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Inbox, Mail, Megaphone, Paperclip, Pin } from "lucide-react";
import { Callout, IconTile, PortalHeader, PortalTabs, StatTile, Surface } from "@/components/portal/kit";
import { Badge, Button, EmptyState, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Notice } from "@/features/communication/types";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { isoNow, portalStamp } from "../shared";
import { setPortalDoc } from "../leave/writes";

/** att_circulars/{noticeId}: the app's private per-teacher state of a notice */
export type CircularState = { id: string; teacherId: string; read?: boolean; ack?: boolean; pinned?: boolean; ackAt?: string };
/** the audiences the teacher app shows to staff (CircularsAdapter._staffAudience) */
export const STAFF_AUDIENCE = /staff|teacher|faculty|all school/i;
/** CIR-{year}-{last 4 of the id}, as the app labels a notice */
export const circularRef = (id: string, sentAt: string) => {
  const tail = id.replace(/[^A-Za-z0-9]/g, "");
  const year = sentAt.length >= 4 ? sentAt.slice(0, 4) : String(new Date().getFullYear());
  return `CIR-${year}-${tail.slice(Math.max(0, tail.length - 4)).toUpperCase()}`;
};
export const categoryOf = (c: string) => {
  const l = c.toLowerCase();
  if (l.includes("event")) return "Events";
  if (l.includes("academic")) return "Academic";
  if (/staff|holiday|fee|campus|transport/.test(l)) return "Admin";
  return "General";
};
/** published staff notices, pinned first then newest */
export function staffNotices(rows: Notice[], states: CircularState[]) {
  const st = new Map(states.map((s) => [s.id, s]));
  return rows.filter((n) => n.status === "Published" && STAFF_AUDIENCE.test(n.audience ?? ""))
    .map((n) => ({ ...n, state: st.get(n.id), isPinned: st.get(n.id)?.pinned ?? n.pinned === true }))
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || String(b.sentAt ?? "").localeCompare(String(a.sentAt ?? "")));
}

export function useStaffNotices() {
  const { staffId } = useStaffProfile();
  const notices = useCollection<Notice>("com_notices", true, [["status", "==", "Published"]] as const);
  const states = useCollection<CircularState>("att_circulars", !!staffId, [["teacherId", "==", staffId]] as const);
  const rows = useMemo(() => staffNotices(notices.rows, states.rows.filter((s) => s.teacherId === staffId)), [notices.rows, states.rows, staffId]);
  return { rows, ready: notices.ready, unread: rows.filter((n) => !n.state?.read).length };
}

export function NoticesView() {
  const { user, staffId, ready } = useStaffProfile();
  const uid = user?.id ?? "";
  const { rows, ready: loaded, unread } = useStaffNotices();
  const toast = useToast();
  const [tab, setTab] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const view = tab === "unread" ? rows.filter((n) => !n.state?.read) : tab === "ack" ? rows.filter((n) => n.state?.ack) : rows;

  const save = async (id: string, patch: Record<string, unknown>, failure: string) => {
    try { await setPortalDoc("att_circulars", id, { id, ...patch, ...portalStamp(staffId, uid) }, true); }
    catch { toast(failure, "error"); }
  };
  const toggle = (n: (typeof rows)[number]) => {
    const next = open === n.id ? null : n.id;
    setOpen(next);
    if (next && !n.state?.read && staffId) void save(n.id, { read: true }, "Could not mark the notice as read");
  };
  const acknowledge = async (n: (typeof rows)[number]) => {
    await save(n.id, { read: true, ack: true, ackAt: isoNow() }, "Could not acknowledge the notice");
    toast("Notice acknowledged");
  };

  if (!ready || !loaded) return <p className="text-on-surface-variant">Loading…</p>;
  const ackCount = rows.filter((n) => n.state?.ack).length;
  const urgentCount = rows.filter((n) => n.urgent && !n.state?.ack).length;
  return (
    <div className="space-y-6">
      <PortalHeader title="Notices" icon={Megaphone} tone="warning" eyebrow="School office" subtitle="Circulars the office published for staff." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="All notices" value={rows.length} icon={Inbox} tone="brand" />
        <StatTile label="Unread" value={unread} icon={Mail} tone={unread ? "warning" : "neutral"} />
        <StatTile label="Acknowledged" value={ackCount} icon={CheckCircle2} tone="success" />
        <StatTile label="Urgent to read" value={urgentCount} icon={AlertTriangle} tone={urgentCount ? "danger" : "neutral"} />
      </div>
      <PortalTabs label="Notice filter" items={[{ id: "all", label: "All", count: rows.length }, { id: "unread", label: "Unread", count: unread }, { id: "ack", label: "Acknowledged" }]} value={tab} onChange={setTab} />
      {view.length === 0 ? <Surface className="p-6"><div className="grid place-items-center gap-1.5 pt-6 text-center"><IconTile icon={tab === "unread" ? CheckCircle2 : Megaphone} tone="neutral" size={48} /></div>
        <EmptyState title={tab === "unread" ? "You are up to date" : "No notices yet"} hint="Published circulars for staff appear here." /></Surface> : (
        <div className="space-y-3">
          {view.map((n) => {
            const expanded = open === n.id;
            const read = !!n.state?.read, acked = !!n.state?.ack;
            return (
              <Surface key={n.id} className={cn("overflow-hidden transition-shadow", expanded && "ring-1 ring-secondary/25", !read && "border-secondary/30")}>
                <button type="button" onClick={() => toggle(n)} aria-expanded={expanded} className="flex w-full cursor-pointer items-start gap-3.5 p-4 text-left transition-colors hover:bg-surface-container-low sm:p-5">
                  <span className="relative">
                    <IconTile icon={n.urgent ? AlertTriangle : n.isPinned ? Pin : Megaphone} tone={n.urgent ? "danger" : n.isPinned ? "warning" : read ? "neutral" : "brand"} size={42} />
                    {!read && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-surface-container-lowest bg-secondary" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={cn("text-[15px]", read ? "font-semibold text-on-surface" : "font-bold text-on-surface")}>{n.title}</span>
                      {!read && <Badge tone="brand">New</Badge>}
                      {n.urgent && <Badge tone="danger">Urgent</Badge>}
                      {n.isPinned && <Pin size={14} className="text-warning" aria-label="Pinned" />}
                      {acked && <Badge tone="success">Acknowledged</Badge>}
                    </span>
                    <span className="mt-1 block text-xs text-on-surface-variant">{circularRef(n.id, n.sentAt ?? "")} · {categoryOf(n.category ?? "")} · {(n.sentAt ?? "").slice(0, 10)}{n.author ? ` · ${n.author}` : ""}</span>
                  </span>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-container text-on-surface-variant">{expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
                </button>
                {expanded && (
                  <div className="border-t border-outline-variant/60 bg-surface-container-low/50 px-4 py-4 sm:px-5">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{n.body || "—"}</p>
                    {n.attachment && <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-xs font-medium text-on-surface-variant"><Paperclip size={14} className="shrink-0 text-secondary" />{n.attachment}{n.attachmentSize ? ` (${n.attachmentSize})` : ""}</p>}
                    {acked
                      ? <Callout tone="success" icon={CheckCircle2} className="mt-4">{`Acknowledged ${String(n.state?.ackAt ?? "").slice(0, 10)}`}</Callout>
                      : <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-info-container/60 px-3.5 py-3">
                        <span className="text-sm text-on-surface-variant">Let the office know you have read this.</span>
                        <Button size="sm" onClick={() => acknowledge(n)}><CheckCircle2 size={14} />Acknowledge</Button>
                      </div>}
                  </div>
                )}
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}
