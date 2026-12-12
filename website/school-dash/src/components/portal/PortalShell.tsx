"use client";
// Staff portal frame (the teacher app's look): a grouped sidebar with the school badge and the signed-in teacher, a slim
// top bar with the page name, academic year and notifications, and on phones the app's bottom dock plus a drawer.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, CalendarDays, ClipboardList, Home, LogOut, Menu, Users, X, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useAuth } from "@/lib/authContext";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { SchoolBadge } from "@/components/shell/Sidebar";
import { PORTAL_GROUPS, PORTAL_NAV, currentHref, visibleLinks } from "./nav";

type School = { id: string; academicYear?: string; gatePass?: boolean };
type Note = { id: string; read?: boolean; teacherId?: string };

export function PortalNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const profile = useStaffProfile();
  const gatePass = !!useCollection<School>("school").rows.find((row) => row.id === "school")?.gatePass;
  const links = visibleLinks({ ...profile, gatePass });
  const current = currentHref(path, links.map((item) => item.href));
  return (
    <nav className="portal-scroll flex-1 overflow-y-auto px-3 pt-1 pb-4" aria-label="Staff portal">
      {PORTAL_GROUPS.map((group) => {
        const items = links.filter((item) => item.group === group.id);
        if (!items.length) return null;
        return (
          <div key={group.id} className="mt-3 first:mt-0">
            {group.label && <p className="px-3 pt-2 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.09em] text-outline">{group.label}</p>}
            <div className="space-y-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const on = href === current;
                return (
                  <Link key={href} href={href} onClick={onNavigate} aria-current={on ? "page" : undefined}
                    className={cn("group flex items-center gap-3 rounded-[10px] px-3 py-2 text-[13.5px] transition-colors",
                      on ? "bg-secondary font-semibold text-white shadow-[0_8px_18px_-10px_rgb(47_79_216/0.9)]" : "font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface")}>
                    <Icon size={18} strokeWidth={on ? 2.3 : 2} className={on ? "text-white" : "text-outline transition-colors group-hover:text-secondary"} />{label}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarUser() {
  const { name, designation, record } = useStaffProfile();
  return (
    <Link href="/me/profile" className="m-3 flex items-center gap-3 rounded-lg border border-outline-variant/80 bg-surface-container-low p-2.5 transition-colors hover:border-secondary/30">
      <Avatar name={name || "—"} size={38} image={record?.photoUrl} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{name}</span><span className="block truncate text-xs text-on-surface-variant">{designation}</span></span>
    </Link>
  );
}

/** the app's bottom dock on phones: four shortcuts and "More" for the drawer */
const DOCK_TEACHING: [string, string, LucideIcon][] = [["/me", "Home", Home], ["/me/timetable", "Timetable", CalendarDays], ["/me/classes", "Classes", Users], ["/me/assignments", "Assignments", ClipboardList]];
const DOCK_STAFF: [string, string, LucideIcon][] = [["/me", "Home", Home], ["/me/notices", "Notices", Bell]];

function Dock({ onMore }: { onMore: () => void }) {
  const path = usePathname();
  const { teaching } = useStaffProfile();
  const items = teaching ? DOCK_TEACHING : DOCK_STAFF;
  const current = currentHref(path, items.map(([href]) => href));
  return (
    <nav aria-label="Shortcuts" className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-2xl border border-outline-variant/80 bg-surface-container-lowest/95 px-1 py-1.5 shadow-pop backdrop-blur lg:hidden">
      {items.map(([href, label, Icon]) => {
        const on = href === current;
        return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10.5px] font-semibold", on ? "text-secondary" : "text-outline")}>
          <span className={cn("grid h-7 w-11 place-items-center rounded-full transition-colors", on && "bg-info-container")}><Icon size={19} strokeWidth={on ? 2.4 : 2} /></span>{label}
        </Link>;
      })}
      <button type="button" onClick={onMore} className="flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10.5px] font-semibold text-outline">
        <span className="grid h-7 w-11 place-items-center rounded-full"><Menu size={19} /></span>More
      </button>
    </nav>
  );
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { logout } = useAuth();
  const profile = useStaffProfile();
  const { name, designation, record, staffId } = profile;
  const school = useCollection<School>("school").rows.find((row) => row.id === "school");
  const ay = school?.academicYear;
  const gatePass = !!school?.gatePass;
  const notes = useCollection<Note>("hm_notifications", !!staffId && !profile.crew && !!profile.user, [["teacherId", "==", staffId]] as const);
  const unread = notes.rows.filter((n) => n.teacherId === staffId && !n.read).length;
  const [menu, setMenu] = useState(false);
  const path = usePathname();
  const [menuPath, setMenuPath] = useState(path);
  if (menuPath !== path) { setMenuPath(path); setMenu(false); }
  useEffect(() => {
    if (!menu) return;
    const key = (event: KeyboardEvent) => event.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [menu]);
  const links = visibleLinks({ ...profile, gatePass });
  const here = PORTAL_NAV.find((item) => item.href === currentHref(path, links.map((l) => l.href)));
  const signOut = async () => { try { await logout(); } finally { router.replace("/login"); } };

  return (
    <div className="portal-theme flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[268px] shrink-0 flex-col border-r border-outline-variant/80 bg-surface-container-lowest lg:flex">
        <SchoolBadge />
        <p className="mx-5 mb-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-info-container px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-secondary"><span className="size-1.5 rounded-full bg-secondary" />Staff portal</p>
        <PortalNavLinks />
        <div className="border-t border-outline-variant/80"><SidebarUser /></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-outline-variant/80 bg-surface-container-lowest/85 px-4 backdrop-blur-md sm:gap-4 sm:px-6 lg:px-8">
          <button onClick={() => setMenu(true)} aria-label="Open navigation menu" aria-expanded={menu} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-outline-variant/80 text-on-surface-variant hover:bg-surface-container lg:hidden"><Menu size={18} /></button>
          {menu && (
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
              <div className="absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]" onClick={() => setMenu(false)} />
              <aside className="absolute top-0 left-0 flex h-full w-[290px] max-w-[85vw] flex-col rounded-r-2xl bg-surface-container-lowest shadow-pop">
                <div className="flex items-start justify-between"><SchoolBadge /><button onClick={() => setMenu(false)} aria-label="Close navigation menu" className="m-4 grid size-8 cursor-pointer place-items-center rounded-full text-outline hover:bg-surface-container"><X size={18} /></button></div>
                <PortalNavLinks onNavigate={() => setMenu(false)} />
                <div className="border-t border-outline-variant/80"><SidebarUser /></div>
              </aside>
            </div>
          )}
          <div className="flex min-w-0 items-center gap-2.5">
            {here && <here.icon size={18} className="hidden shrink-0 text-secondary sm:block" />}
            <p className="truncate text-[15px] font-bold text-on-surface">{here?.label ?? "Staff portal"}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            {ay && <span className="hidden h-8 items-center gap-1.5 rounded-full bg-info-container px-3 text-xs font-bold text-secondary md:flex"><CalendarDays size={13} />AY {ay}</span>}
            {!profile.crew && <Link href="/me/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative grid size-9 place-items-center rounded-full border border-outline-variant/80 text-on-surface-variant transition-colors hover:bg-surface-container hover:text-secondary">
              <Bell size={17} />
              {unread > 0 && <span className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-error px-1 text-[10px] font-bold text-white ring-2 ring-surface-container-lowest">{unread > 9 ? "9+" : unread}</span>}
            </Link>}
            <Link href="/me/profile" aria-label="My profile" className="flex items-center gap-2.5 rounded-full py-1 pr-1 pl-1 transition-colors hover:bg-surface-container sm:pr-3">
              <Avatar name={name || "—"} size={34} image={record?.photoUrl} />
              <span className="hidden text-left sm:block">
                <span className="block max-w-40 truncate text-[13px] font-semibold leading-4">{name}</span>
                <span className="block max-w-40 truncate text-[11px] text-on-surface-variant">{designation}</span>
              </span>
            </Link>
            <button onClick={signOut} aria-label="Sign out" title="Sign out" className="grid size-9 cursor-pointer place-items-center rounded-full text-on-surface-variant transition-colors hover:bg-error-container hover:text-error"><LogOut size={17} /></button>
          </div>
        </header>
        <main className="portal-rise mx-auto w-full max-w-[1320px] flex-1 px-4 pt-5 pb-28 sm:px-6 sm:pt-7 lg:px-8 lg:pb-10">{children}</main>
      </div>
      {!profile.crew && <Dock onMore={() => setMenu(true)} />}
    </div>
  );
}
