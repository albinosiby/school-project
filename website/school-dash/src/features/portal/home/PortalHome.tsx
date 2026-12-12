"use client";
// Staff portal home (contract §2 /me): greeting hero with today's figures; for teachers the "now" card (live period, Mark
// attendance until that period's register is in), "Needs your attention" (substitutions to answer, begun periods without a
// register) and quick actions; today's check-in, today's periods as a timeline with substitutions overlaid, pending
// substitutions, the latest leave request and the newest notices, plus every section. Mirrors the teacher app's home.
import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowRight, BellRing, BookOpenCheck, CalendarCheck, CalendarDays, CheckCircle2, ClipboardList, Clock, Coffee, FolderOpen, GraduationCap, Megaphone, Replace, Sparkles, type LucideIcon,
} from "lucide-react";
import { Badge, ProgressBar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PORTAL_GROUPS, visibleLinks } from "@/components/portal/nav";
import { Callout, Hero, HeroStat, IconTile, Panel, PanelLink, StatTile, Surface, type PortalTone } from "@/components/portal/kit";
import { subStatus, type AttRec, type Period, type Substitution } from "@/features/ops/logic";
import { clsLabel, dayOfIso } from "@/features/ops/shared";
import { t12 } from "@/features/people/checkins";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { CheckInCard } from "../leave/CheckInCard";
import { byNewest, statusTone, type PortalLeave } from "../leave/logic";
import { useStaffNotices } from "../notices/NoticesView";
import type { ClassDoc, MobilePolicy } from "../teaching";
import {
  attendanceHref, attentionItems, bellsOf, clockOf, markedFor, markedLabel, markedMap, nowInfo, teachingSlots, todaySlots, toMin,
  type AttentionItem, type Marked, type NowInfo, type Slot,
} from "./logic";

export { todaySlots };

const longDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

export function PortalHome() {
  const profile = useStaffProfile();
  if (profile.crew) return <CrewHome name={profile.name} designation={profile.designation} driver={profile.user?.role === "driver"} />;
  return <StaffHome />;
}

/** Drivers use the Driver app and bus helpers (attendants) the Edvio Staff app for trips, bus attendance and leave; the portal has no crew pages yet. */
function CrewHome({ name, designation, driver }: { name: string; designation: string; driver: boolean }) {
  return <div className="space-y-5">
    <Hero>
      <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-white/70">Staff portal</p>
      <h1 className="mt-1 text-[28px] font-extrabold leading-9 tracking-tight">Hello, {name}</h1>
      <p className="text-sm text-white/80">{designation}</p>
    </Hero>
    <Surface className="p-6"><div className="mx-auto grid max-w-md place-items-center gap-2 py-6 text-center">
      <IconTile icon={BookOpenCheck} size={52} />
      <p className="mt-2 font-bold">Bus crew pages are not on the web yet</p>
      <p className="text-sm text-on-surface-variant">Trips, bus attendance, check-ins and leave requests are in the {driver ? "Driver app" : "Edvio Staff app"}. Contact the school office for anything else.</p>
    </div></Surface>
  </div>;
}

function StaffHome() {
  const profile = useStaffProfile();
  const { name, designation, staffId, teaching, ready } = profile;
  const now = useNow(60_000);
  const { today, minute, hour } = clockOf(now);
  const periods = useCollection<Period>("ops_periods", teaching, [["teacherId", "==", staffId]] as const);
  const subs = useCollection<Substitution>("ops_substitutions", teaching, [["substituteTeacherId", "==", staffId]] as const);
  const school = useCollection<MobilePolicy>("school", teaching);
  const classes = useCollection<ClassDoc>("classes", teaching);
  const registers = useCollection<AttRec>("ops_attendance", teaching, [["date", "==", today]] as const);
  const leaves = useCollection<PortalLeave>("staff_leaves", !!staffId, [["staffId", "==", staffId]] as const);
  const notices = useStaffNotices();
  const policy = school.rows.find((row) => row.id === "mobile");
  const bells = useMemo(() => bellsOf(policy), [policy]);
  const mySubs = useMemo(() => subs.rows.filter((s) => s.substituteTeacherId === staffId), [subs.rows, staffId]);
  const slots = useMemo(() => todaySlots(periods.rows.filter((p) => p.teacherId === staffId), mySubs, today, bells), [periods.rows, mySubs, staffId, today, bells]);
  const marked = useMemo(() => markedMap(registers.rows, today), [registers.rows, today]);
  const working = dayOfIso(today) !== "Sun";
  const taught = working ? teachingSlots(slots) : [];
  const info = nowInfo(taught, bells, minute);
  const classTeacherOf = classes.rows.filter((c) => c.classTeacherId === staffId && c.deleted !== true).map((c) => c.id).sort();
  const attention = teaching ? attentionItems({ today, minute, slots, subs: mySubs, marked, started: working && info.started, classTeacherOf, label: clsLabel, time: t12 }) : [];
  const pendingSubs = mySubs.filter((s) => subStatus(s.status) === "Assigned" && s.date >= today).length;
  const latestLeave = byNewest(leaves.rows.filter((l) => l.staffId === staffId))[0];
  const markedCount = taught.filter((s) => markedFor(marked, s.classId, s.period)).length;
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      <Hero>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/90 ring-1 ring-white/20"><CalendarDays size={12} />{longDate(today)}</p>
            <h1 className="mt-3 text-[26px] font-extrabold leading-8 tracking-tight sm:text-[30px] sm:leading-9">{ready ? `${greeting}, ${name}` : "Loading…"}</h1>
            {designation && <p className="mt-0.5 text-sm text-white/80">{designation}</p>}
          </div>
          {teaching && <Link href="/me/timetable" className="hidden items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-secondary shadow-sm transition hover:bg-white/90 sm:inline-flex"><CalendarDays size={15} />My timetable</Link>}
        </div>
        <div className={cn("mt-5 grid gap-2.5", teaching ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2")}>
          {teaching && <HeroStat label="Classes today" value={working ? taught.length : 0} />}
          {teaching && <HeroStat label="Registers in" value={`${markedCount}/${taught.length}`} />}
          {teaching && <HeroStat label="Covers to answer" value={pendingSubs} warn={pendingSubs > 0} />}
          <HeroStat label="New notices" value={notices.unread} warn={notices.unread > 0} />
          {!teaching && <HeroStat label="Leave" value={latestLeave?.status ?? "None"} />}
        </div>
      </Hero>

      {teaching && (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="lg:col-span-3"><NowCard info={info} today={today} marked={marked} ready={periods.ready} /></div>
          <div className="lg:col-span-2"><AttentionCard items={attention} ready={periods.ready && registers.ready} /></div>
        </div>
      )}

      {teaching && <QuickActions />}

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Panel title="Today's periods" icon={Clock} className="lg:col-span-2"
          subtitle={teaching ? `${dayOfIso(today)} · ${slots.length} period${slots.length === 1 ? "" : "s"}` : undefined}
          actions={teaching && <PanelLink href="/me/timetable">My timetable</PanelLink>}>
          {!teaching ? <Empty icon={CalendarDays} title="Only teachers have a timetable" hint="Your check-in, leave, notices and profile are on this portal." />
            : !periods.ready ? <p className="text-sm text-on-surface-variant">Loading…</p>
            : slots.length === 0 ? <Empty icon={Coffee} title="No periods today" hint={dayOfIso(today) === "Sun" ? "Enjoy your Sunday." : "Nothing on your timetable for today."} />
            : (
              <ul aria-label="Today's periods" className="relative space-y-2.5 before:absolute before:top-3 before:bottom-3 before:left-[27px] before:w-px before:bg-outline-variant">
                {slots.map((s) => <PeriodRow key={`${s.id}_${s.cover ? "c" : "p"}`} s={s} today={today} begun={working && toMin(s.from) <= minute} live={info.live?.period === s.period && !!info.live && info.live.classId === s.classId}
                  done={working && toMin(s.to) <= minute} m={markedFor(marked, s.classId, s.period)} />)}
              </ul>
            )}
        </Panel>
        <div className="space-y-5">
          <CheckInCard />
          {teaching && <StatTile label="Pending substitutions" value={pendingSubs} icon={Replace} tone={pendingSubs ? "warning" : "neutral"} href="/me/substitutions" sub={pendingSubs ? "Accept or decline" : "Nothing to cover"} />}
          <Panel role="group" aria-label="Leave status" title="Leave status" icon={BookOpenCheck} tone="purple" actions={<PanelLink href="/me/leave">Leave &amp; check-in</PanelLink>}>
            {latestLeave ? (
              <div className="space-y-1 rounded-md bg-surface-container-low p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold">{latestLeave.type || "Leave"}</span><Badge tone={statusTone(latestLeave.status)}>{latestLeave.status}</Badge></div>
                <p className="text-on-surface-variant">{latestLeave.to && latestLeave.to !== latestLeave.from ? `${latestLeave.from} to ${latestLeave.to}` : latestLeave.from}{latestLeave.days ? ` · ${latestLeave.days} day${Number(latestLeave.days) === 1 ? "" : "s"}` : ""}</p>
                {latestLeave.decisionNote && <p className="text-xs text-on-surface-variant">{latestLeave.decisionNote}</p>}
              </div>
            ) : <p className="text-sm text-on-surface-variant">No leave requests yet.</p>}
          </Panel>
          <Panel title="Latest notices" icon={Megaphone} tone="warning" actions={<PanelLink href="/me/notices">All notices{notices.unread ? ` (${notices.unread} new)` : ""}</PanelLink>}>
            {notices.rows.length === 0 ? <p className="text-sm text-on-surface-variant">No notices yet.</p> : (
              <ul className="-mx-2 space-y-0.5">
                {notices.rows.slice(0, 3).map((n) => (
                  <li key={n.id}>
                    <Link href="/me/notices" className="flex items-start gap-2.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-surface-container-low">
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.state?.read ? "bg-outline-variant" : "bg-secondary")} />
                      <span className="min-w-0"><span className={cn("block truncate", n.state?.read ? "text-on-surface-variant" : "font-semibold")}>{n.title}</span><span className="block text-xs text-outline">{(n.sentAt ?? "").slice(0, 10)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Sections />
      {teaching && <p className="flex items-center gap-1.5 text-xs text-outline"><CalendarDays size={12} />Periods come from the school timetable; substitutions the office assigns to you appear on the day.</p>}
    </div>
  );
}

function Empty({ icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return <div className="grid place-items-center gap-1.5 py-10 text-center">
    <IconTile icon={icon} tone="neutral" size={48} />
    <p className="mt-2 font-semibold">{title}</p>
    {hint && <p className="max-w-sm text-sm text-on-surface-variant">{hint}</p>}
  </div>;
}

/** every section of the portal, grouped like the sidebar */
function Sections() {
  const profile = useStaffProfile();
  const gatePass = !!useCollection<{ id: string; gatePass?: boolean }>("school").rows.find((r) => r.id === "school")?.gatePass;
  const links = visibleLinks({ ...profile, gatePass }).filter((item) => item.href !== "/me");
  const tones: Record<string, PortalTone> = { teaching: "brand", students: "success", duties: "warning", me: "purple" };
  return <section aria-label="Sections" className="space-y-4">
    <h2 className="text-[15px] font-bold">Everything in the portal</h2>
    {PORTAL_GROUPS.map((g) => {
      const items = links.filter((l) => l.group === g.id);
      if (!items.length) return null;
      return <div key={g.id}>
        <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.09em] text-outline">{g.label}</p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
          {items.map(({ href, label, icon }) => (
            <Link key={href} href={href} className="group flex items-center gap-3 rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-3 shadow-card transition hover:-translate-y-0.5 hover:border-secondary/30">
              <IconTile icon={icon} tone={tones[g.id] ?? "brand"} size={34} />
              <span className="min-w-0 flex-1 text-[13px] font-semibold leading-tight">{label}</span>
              <ArrowRight size={14} className="hidden shrink-0 text-outline transition-transform group-hover:translate-x-0.5 group-hover:text-secondary sm:block" />
            </Link>
          ))}
        </div>
      </div>;
    })}
  </section>;
}

function PeriodRow({ s, today, begun, done, live, m }: { s: Slot; today: string; begun: boolean; done: boolean; live: boolean; m: Marked | null }) {
  const takes = !s.cover || s.status === "Accepted";
  return (
    <li className="relative flex items-stretch gap-3">
      <span className={cn("z-10 grid size-14 shrink-0 place-content-center rounded-xl text-center ring-4 ring-surface-container-lowest",
        live ? "bg-secondary text-white" : done ? "bg-surface-container text-on-surface-variant" : "bg-info-container text-secondary")}>
        <span className="text-sm font-extrabold leading-4">P{s.period}</span>
        <span className="text-[10px] font-medium opacity-80">{s.time ? t12(s.time).replace(/ (AM|PM)$/, "") : "—"}</span>
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border px-3.5 py-2.5", live ? "border-secondary/40 bg-info-container/60" : "border-outline-variant/80 bg-surface-container-lowest")}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-on-surface-variant"><span className="font-bold text-on-surface">{clsLabel(s.classId)}</span> · {s.subject}{s.room ? ` · ${s.room}` : ""}</p>
          <p className="text-xs text-outline">{s.time ? t12(s.time) : "—"}{live ? " · in progress" : ""}</p>
        </div>
        {s.cover && <Badge tone={s.status === "Accepted" ? "success" : "warning"}>{s.status === "Accepted" ? "Substitution" : "Substitution · to accept"}</Badge>}
        {takes && m && <Badge tone="success">Marked · {m.present}/{m.total}</Badge>}
        {takes && !m && begun && <Link href={attendanceHref(s.classId, s.period, today)}><Badge tone="danger">Not marked</Badge></Link>}
      </div>
    </li>
  );
}

/** The "now" card (the app's NowCard): the live period with progress and Mark attendance — or, once that period's register
 * is in, "Attendance marked · x/y present" with View — else the break / no class state and the next period. */
function NowCard({ info, today, marked, ready }: { info: NowInfo; today: string; marked: Map<string, Marked>; ready: boolean }) {
  const { live, next, brk } = info;
  const nextRow = (dark: boolean) => next && (
    <div className={cn("mt-4 flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm", dark ? "bg-white/12 ring-1 ring-white/15" : "border border-outline-variant/80 bg-surface-container-low")}>
      <ArrowRight size={15} className={cn("shrink-0", dark ? "text-white/80" : "text-secondary")} />
      <span className="min-w-0 flex-1 truncate"><span className="font-semibold">Next:</span> Period {next.period} · {clsLabel(next.classId)} {next.subject}{next.room ? ` (${next.room})` : ""}</span>
      <span className={cn("shrink-0 font-bold", dark ? "text-white" : "text-secondary")}>{t12(next.from)}</span>
    </div>
  );
  if (!ready) return <Surface className="h-full p-5"><p className="text-sm text-on-surface-variant">Loading…</p></Surface>;
  if (!live) {
    return (
      <Surface role="region" aria-label="Now" className="flex h-full flex-col p-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-warning-container px-2.5 py-1 text-[11px] font-bold tracking-wide text-warning">{brk ? brk.label.toUpperCase() : info.started ? "NO CLASS RIGHT NOW" : "SCHOOL DAY NOT STARTED"}</span>
        <div className="mt-4 flex items-center gap-3">
          <IconTile icon={brk ? Coffee : Sparkles} tone={brk ? "warning" : "brand"} size={44} />
          <div><h2 className="text-xl font-bold tracking-tight">{brk ? `Break until ${t12(brk.to)}` : "No class in progress"}</h2>
            <p className="text-sm text-on-surface-variant">{next ? `Your next class starts at ${t12(next.from)}.` : "You have no more periods today."}</p></div>
        </div>
        <div className="mt-auto">{nextRow(false)}</div>
      </Surface>
    );
  }
  const m = markedFor(marked, live.classId, live.period);
  const href = attendanceHref(live.classId, live.period, today);
  const pct = info.length ? Math.round((info.done / info.length) * 100) : 0;
  return (
    <Hero role="region" aria-label="Now" className="h-full">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold tracking-wide text-secondary"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-secondary/60" /><span className="relative size-2 rounded-full bg-secondary" /></span>NOW · PERIOD {live.period}</span>
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-white/20">{t12(live.from)} – {t12(live.to)}</span>
        {live.cover && <span className="rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[11px] font-bold text-[#047857]">Substitution</span>}
      </div>
      <div className="mt-4 flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="truncate text-2xl font-extrabold tracking-tight">{clsLabel(live.classId)}</h2><p className="text-sm text-white/80">{live.subject}</p></div>
        {live.room && <span className="shrink-0 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold ring-1 ring-white/20">{live.room}</span>}
      </div>
      <div className="mt-4 rounded-lg bg-white/12 p-3 ring-1 ring-white/15">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs"><span className="text-white/75">Period progress</span><span className="font-semibold">{info.done} of {info.length} mins <span className="text-white/75">({pct}%)</span></span></div>
        <ProgressBar value={pct} className="!bg-white/20 [&>div]:!bg-white" />
      </div>
      <div className="mt-4">
        {m ? (
          <div className="flex items-center gap-2 rounded-lg bg-white px-3.5 py-2.5 text-sm text-success">
            <CheckCircle2 size={18} className="shrink-0" />
            <span className="min-w-0 flex-1 font-semibold">Attendance marked · {markedLabel(m)}</span>
            <Link href={href} className="shrink-0 font-semibold text-secondary hover:underline" aria-label={`View attendance of ${clsLabel(live.classId)} period ${live.period}`}>View</Link>
          </div>
        ) : (
          <Link href={href} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-bold text-secondary shadow-sm transition hover:bg-white/90">
            <CalendarCheck size={17} />Mark attendance
          </Link>
        )}
      </div>
      {nextRow(true)}
    </Hero>
  );
}

function AttentionCard({ items, ready }: { items: AttentionItem[]; ready: boolean }) {
  return (
    <Panel role="region" aria-label="Needs your attention" title="Needs your attention" icon={BellRing} tone={items.length ? "danger" : "success"} className="flex h-full flex-col"
      subtitle={ready && items.length ? `${items.length} item${items.length === 1 ? "" : "s"}` : undefined}
      actions={<PanelLink href="/me/assignments">Assignments</PanelLink>}>
      {!ready ? <p className="text-sm text-on-surface-variant">Loading…</p> : !items.length ? (
        <Callout tone="success" icon={CheckCircle2} title={<span className="text-on-surface">All caught up</span>}>Nothing is waiting for you right now.</Callout>
      ) : (
        <ul aria-label="Needs your attention" className="-mx-2 space-y-0.5">
          {items.map((i) => (
            <li key={i.id}>
              <Link href={i.href} className="flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-surface-container-low">
                <IconTile icon={i.kind === "sub" ? Replace : CalendarCheck} tone={i.tone === "warning" ? "warning" : "danger"} size={34} />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{i.title}</span><span className="block truncate text-xs text-on-surface-variant">{i.sub}</span></span>
                <ArrowRight size={14} className="shrink-0 text-outline" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const QUICK: { href: string; label: string; icon: LucideIcon; tone: PortalTone }[] = [
  { href: "/me/attendance", label: "Attendance", icon: CalendarCheck, tone: "brand" },
  { href: "/me/assignments", label: "Assignments", icon: ClipboardList, tone: "warning" },
  { href: "/me/marks", label: "Enter marks", icon: GraduationCap, tone: "purple" },
  { href: "/me/resources", label: "Resources", icon: FolderOpen, tone: "success" },
];

/** Four equal cards (the app's quick actions: one fixed size whatever the label). */
function QuickActions() {
  return (
    <nav aria-label="Quick actions" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {QUICK.map(({ href, label, icon, tone }) => (
        <Link key={href} href={href} className="group block h-full">
          <div className="flex h-full flex-col items-center gap-2 rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 text-center shadow-card transition group-hover:-translate-y-0.5 group-hover:border-secondary/30 sm:flex-row sm:gap-3 sm:text-left">
            <IconTile icon={icon} tone={tone} size={42} />
            <span className="line-clamp-2 text-sm font-bold leading-tight">{label}</span>
          </div>
        </Link>
      ))}
    </nav>
  );
}
