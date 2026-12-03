import { Award, BookOpenCheck, Bus, ClipboardCheck, GraduationCap, Banknote, LayoutDashboard, MessagesSquare, Settings2, UserPlus, Users, Briefcase, School } from "lucide-react";

export const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admissions", label: "Admissions", icon: UserPlus },
  { href: "/students", label: "Students & Guardians", icon: Users },
  { href: "/certificates", label: "Certificates", icon: Award },
  { href: "/staff", label: "Staff & HR", icon: Briefcase },
  { href: "/tasks", label: "Staff Tasks", icon: ClipboardCheck },
  { href: "/classes", label: "Classes & Assignments", icon: School },
  { href: "/lesson-plans", label: "Lesson Plans", icon: BookOpenCheck },
  { href: "/transport", label: "Transport", icon: Bus },
  { href: "/exams", label: "Exams & Results", icon: GraduationCap },
  { href: "/fees", label: "Fees & Payments", icon: Banknote },
  { href: "/communication", label: "Communication", icon: MessagesSquare },
  { href: "/settings", label: "Settings & Year End", icon: Settings2 },
] as const;

export const EXTRA_PAGES = [
  { href: "/settings?section=timetable", label: "Timetable" },
  { href: "/approvals", label: "Approvals Inbox" },
  { href: "/calendar", label: "Academic Calendar" },
  { href: "/notifications", label: "Notifications" },
  { href: "/communication", label: "Circulars & Notices" },
  { href: "/profile", label: "My Profile" },
] as const;
