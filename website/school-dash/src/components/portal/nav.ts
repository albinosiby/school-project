import { Bell, BookMarked, BookOpenCheck, DoorOpen, FileCheck2, FileQuestion, FolderOpen, HeartPulse, IdCard, Smile, TrendingUp, UsersRound, CalendarDays, ClipboardCheck, CalendarCheck, ClipboardList, GraduationCap, Home, MessagesSquare, Megaphone, Replace, UserRound, Users, Video, UserPlus, Shield, Wrench } from "lucide-react";

/** Sidebar sections, in order. */
export const PORTAL_GROUPS = [
  { id: "main", label: "" },
  { id: "teaching", label: "Teaching" },
  { id: "students", label: "Students & parents" },
  { id: "duties", label: "Duties" },
  { id: "me", label: "My account" },
] as const;
export type PortalGroup = (typeof PORTAL_GROUPS)[number]["id"];

/** Staff portal navigation (docs/STAFF_PORTAL_CONTRACT.md §2). `teaching` links show for teacher accounts only;
 * `addStaff` shows when the signed-in designation may add staff (functions/staffRoles.json); `reviewer` for the principal,
 * vice principal and HODs; `nonTeaching` (staff tasks) for non-teaching staff. `group` places the link in a sidebar section. */
export const PORTAL_NAV = [
  { href: "/me", label: "Home", icon: Home, group: "main" },
  { href: "/me/timetable", label: "My timetable", icon: CalendarDays, teaching: true, group: "teaching" },
  { href: "/me/attendance", label: "Class attendance", icon: CalendarCheck, teaching: true, group: "teaching" },
  { href: "/me/attendance/trends", label: "Attendance trends", icon: TrendingUp, teaching: true, group: "teaching" },
  { href: "/me/classes", label: "My classes", icon: Users, teaching: true, group: "teaching" },
  { href: "/me/assignments", label: "Assignments", icon: ClipboardList, teaching: true, group: "teaching" },
  { href: "/me/resources", label: "Resources", icon: FolderOpen, teaching: true, group: "teaching" },
  { href: "/me/plans", label: "Lesson plans", icon: BookMarked, teaching: true, group: "teaching" },
  { href: "/me/tests", label: "Online tests", icon: FileQuestion, teaching: true, group: "teaching" },
  { href: "/me/marks", label: "Marks entry", icon: GraduationCap, teaching: true, group: "teaching" },
  { href: "/me/live", label: "Live classes", icon: Video, teaching: true, group: "teaching" },
  { href: "/me/behaviour", label: "Behaviour log", icon: Smile, teaching: true, group: "students" },
  { href: "/me/documents", label: "Student documents", icon: FileCheck2, teaching: true, group: "students" },
  { href: "/me/medical-slips", label: "Medical slips", icon: HeartPulse, teaching: true, group: "students" },
  { href: "/me/meetings", label: "Parent meetings", icon: UsersRound, teaching: true, group: "students" },
  { href: "/me/messages", label: "Parent messages", icon: MessagesSquare, teaching: true, group: "students" },
  { href: "/me/substitutions", label: "Substitutions", icon: Replace, teaching: true, group: "duties" },
  { href: "/me/duties", label: "Exam duties", icon: Shield, teaching: true, group: "duties" },
  { href: "/me/lesson-plans", label: "Lesson plan reviews", icon: ClipboardCheck, reviewer: true, group: "duties" },
  { href: "/me/tasks", label: "Tasks", icon: Wrench, nonTeaching: true, group: "duties" },
  { href: "/me/leave", label: "Leave & check-in", icon: BookOpenCheck, group: "me" },
  { href: "/me/gate-pass", label: "Gate pass", icon: DoorOpen, gatePass: true, group: "me" },
  { href: "/me/notices", label: "Notices", icon: Megaphone, group: "me" },
  { href: "/me/notifications", label: "Notifications", icon: Bell, group: "me" },
  { href: "/me/profile", label: "My profile", icon: UserRound, group: "me" },
  { href: "/me/id-card", label: "Faculty ID", icon: IdCard, group: "me" },
  { href: "/me/add-staff", label: "Add staff", icon: UserPlus, addStaff: true, group: "me" },
] as const;
export type PortalNavItem = (typeof PORTAL_NAV)[number];

/** the links this account may open (crew: home only) */
export function visibleLinks(p: { crew: boolean; teaching: boolean; canAddStaff: boolean; reviewer: boolean; gatePass?: boolean }): PortalNavItem[] {
  return PORTAL_NAV.filter((item) => (p.crew ? item.href === "/me" : (!("teaching" in item) || p.teaching) && (!("addStaff" in item) || p.canAddStaff) && (!("reviewer" in item) || p.reviewer) && (!("nonTeaching" in item) || !p.teaching) && (!("gatePass" in item) || !!p.gatePass)));
}

/** the most specific link matching the path (/me/attendance/trends over /me/attendance) */
export function currentHref(path: string, hrefs: readonly string[]) {
  return hrefs.filter((href) => (href === "/me" ? path === "/me" : path === href || path.startsWith(href + "/")))
    .sort((a, b) => b.length - a.length)[0];
}
