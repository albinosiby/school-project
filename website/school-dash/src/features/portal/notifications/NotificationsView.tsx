"use client";
// /me/notifications: the signed-in staff member's inbox — the private `hm_notifications` rows the server writes for them
// (teacher app notifications_screen.dart / notification_detail_screen.dart). Filters (All, Unread, category), mark one
// read or unread, mark all read, clear the read ones, and open the matching /me/* page. Every staff role uses it
// (firestore.rules: teachers and non-teaching staff read and write their own hm_* rows).
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight, BellOff, BellRing, BookOpenCheck, CalendarDays, CheckCheck, ClipboardList, GraduationCap, Inbox, Mail, MailOpen, Megaphone, MessageCircle,
  Replace, ShieldCheck, Trash2, Users, Video, Bell, type LucideIcon,
} from "lucide-react";
import { IconTile, PortalHeader, StatTile, Surface } from "@/components/portal/kit";
import { Button, EmptyState, LoadingSkeleton, Modal, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { agoLabel, applyFilter, byNewest, filtersOf, grouped, hrefLabel, notificationHref, toneOf, type Filter, type NotificationDoc } from "./logic";

const ICONS: Record<string, LucideIcon> = {
  leave: BookOpenCheck, homework: ClipboardList, assignment: Users, exam: GraduationCap, chat: MessageCircle, message: MessageCircle,
  circular: Megaphone, notice: Megaphone, attendance: ShieldCheck, meeting: Users, ptm: Users, live: Video, substitution: Replace,
  event: CalendarDays, lesson: BookOpenCheck,
};

export function NotificationsView() {
  const toast = useToast();
  const { staffId, user, crew } = useStaffProfile();
  const enabled = !!user && !!staffId && !crew;
  const store = useCollection<NotificationDoc>("hm_notifications", enabled, [["teacherId", "==", staffId]]);
  const rows = useMemo(() => store.rows.filter((n) => n.teacherId === staffId).sort(byNewest), [store.rows, staffId]);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = new Date();

  if (!enabled) return <Surface className="mx-auto max-w-3xl p-6"><EmptyState title="No notifications" hint="Notifications are for staff accounts linked to a staff record." /></Surface>;
  if (!store.ready && !store.error) return <LoadingSkeleton variant="table" label="Loading notifications…" />;

  const filters = filtersOf(rows);
  const active = filters.some((f) => f.id === filter) ? filter : "all";
  const shown = applyFilter(rows, active);
  const unread = rows.filter((n) => !n.read);
  const read = rows.filter((n) => n.read);
  const fail = (error: unknown, fallback: string) => toast(error instanceof Error && error.message ? error.message : fallback, "error");

  const setRead = async (n: NotificationDoc, value: boolean) => {
    if (!!n.read === value) return;
    try { await store.update(n.id, { read: value }); } catch (error) { fail(error, "Could not update the notification"); }
  };
  const markAll = async () => {
    setBusy(true);
    try { await Promise.all(unread.map((n) => store.update(n.id, { read: true }))); toast(`${unread.length} marked as read`); }
    catch (error) { fail(error, "Could not mark everything as read"); }
    finally { setBusy(false); }
  };
  const clearRead = async () => {
    setBusy(true);
    try { await Promise.all(read.map((n) => store.remove(n.id))); setClearing(false); toast(`${read.length} ${read.length === 1 ? "notification" : "notifications"} cleared`); }
    catch (error) { fail(error, "Could not clear notifications"); }
    finally { setBusy(false); }
  };
  const toggle = (n: NotificationDoc) => { setOpenId(openId === n.id ? null : n.id); void setRead(n, true); };

  const todayCount = grouped(rows, now).find((g) => g.group === "Today")?.items.length ?? 0;

  return <div className="mx-auto max-w-3xl space-y-6">
    <PortalHeader title="Notifications" icon={Bell} subtitle={unread.length ? `${unread.length} unread` : "All caught up"} actions={<>
      <Button variant="outline" onClick={markAll} disabled={busy || !unread.length} className="max-sm:flex-1"><CheckCheck size={16} />Mark all read</Button>
      <Button variant="ghost" onClick={() => setClearing(true)} disabled={busy || !read.length} aria-label="Clear read notifications"><Trash2 size={16} /><span className="hidden sm:inline">Clear read</span></Button>
    </>} />
    <div className="grid grid-cols-3 gap-3">
      <StatTile label="Unread" value={unread.length} icon={BellRing} tone={unread.length ? "brand" : "neutral"} />
      <StatTile label="Today" value={todayCount} icon={CalendarDays} tone="success" />
      <StatTile label="In your inbox" value={rows.length} icon={Inbox} tone="neutral" />
    </div>
    {store.error && <p role="alert" className="rounded-md bg-error-container px-3.5 py-3 text-sm text-on-error-container">{store.error.message}</p>}
    <div role="group" aria-label="Filter" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {filters.map((f) => <button key={f.id} type="button" aria-pressed={active === f.id} onClick={() => setFilter(f.id)}
        className={cn("inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
          active === f.id ? "border-secondary bg-secondary text-white shadow-sm" : "border-outline-variant/80 bg-surface-container-lowest text-on-surface-variant hover:border-secondary/40 hover:text-on-surface")}>
        {f.label} <span className={cn("rounded-full px-1.5 text-[11px]", active === f.id ? "bg-white/20" : "bg-surface-container")}>{f.count}</span></button>)}
    </div>
    {!shown.length ? <Surface className="p-6"><div className="grid place-items-center pt-6"><IconTile icon={BellOff} tone="neutral" size={48} /></div>
      <EmptyState title={active === "unread" ? "No unread notifications" : "No notifications"} hint="Circulars, meetings, duties and messages show up here." /></Surface>
      : grouped(shown, now).map((g) => <section key={g.group} aria-label={g.group} className="space-y-2.5">
        <h2 className="px-1 text-[11px] font-bold uppercase tracking-[0.09em] text-outline">{g.group}</h2>
        <Surface className="divide-y divide-outline-variant/60 overflow-hidden">
          {g.items.map((n) => {
            const Icon = ICONS[n.type ?? ""] ?? Bell;
            const href = notificationHref(n);
            const open = openId === n.id;
            return <article key={n.id} aria-label={n.title || "Notification"} className={cn("relative transition-colors", !n.read && "bg-info-container/30")}>
              {!n.read && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-secondary" />}
              <div className="flex items-start gap-3 px-4 py-3.5">
                <IconTile icon={Icon} tone={toneOf(n.type ?? "")} size={40} className="mt-0.5" />
                <button type="button" aria-expanded={open} onClick={() => toggle(n)} className="min-w-0 flex-1 cursor-pointer text-left">
                  <span className="flex items-center gap-2">
                    {!n.read && <span aria-label="Unread" className="size-2 shrink-0 rounded-full bg-secondary" />}
                    <span className={cn("min-w-0 flex-1 truncate text-sm", n.read ? "font-medium text-on-surface" : "font-bold text-on-surface")}>{n.title || "Notification"}</span>
                    <span className="shrink-0 text-xs text-outline">{agoLabel(String(n.at ?? ""), now)}</span>
                  </span>
                  {(n.tag || n.category) && <span className="mt-0.5 block text-xs font-semibold text-on-surface-variant">{[n.tag, n.urgent ? "Urgent" : ""].filter(Boolean).join(" · ") || n.category}</span>}
                  {n.body && <span className={cn("mt-1 block text-sm text-on-surface-variant", open ? "whitespace-pre-wrap" : "line-clamp-2")}>{n.body}</span>}
                </button>
                <button type="button" onClick={() => setRead(n, !n.read)} aria-label={n.read ? `Mark "${n.title}" unread` : `Mark "${n.title}" read`}
                  title={n.read ? "Mark unread" : "Mark read"} className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-outline transition-colors hover:bg-surface-container hover:text-secondary">
                  {n.read ? <Mail size={16} /> : <MailOpen size={16} />}
                </button>
              </div>
              {open && href && <div className="px-4 pb-3.5 pl-[68px]">
                <Link href={href} onClick={() => void setRead(n, true)} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-secondary/90">
                  {hrefLabel(href)}<ArrowRight size={14} /></Link>
              </div>}
            </article>;
          })}
        </Surface>
      </section>)}
    <Modal open={clearing} onClose={() => setClearing(false)} title="Clear read notifications?"
      footer={<><Button variant="ghost" onClick={() => setClearing(false)}>Keep</Button><Button variant="danger" disabled={busy} onClick={clearRead}>Clear {read.length}</Button></>}>
      <p>This removes the {read.length} read {read.length === 1 ? "notification" : "notifications"} from your inbox. Unread ones stay.</p>
    </Modal>
  </div>;
}
