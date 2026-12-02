// Pure logic of the staff portal's notifications inbox (/me/notifications). No React, no Firebase.
// Rows are the teacher app's private `hm_notifications` (PrivateAdapter, teacherId = staffId), written by the Cloud
// Functions' `notify()` (functions/index.js: {type, category, tag, title, body, route, read, at, ord}) and by the app
// messaging broadcast (functions/appMessaging.js). The app routes (`route`) are mapped to the matching /me/* page.

export type NotificationDoc = {
  id: string; teacherId?: string; type?: string; category?: string; tag?: string; title?: string; body?: string; route?: string;
  read?: boolean; at?: string; ord?: number; noticeId?: string; urgent?: boolean; source?: string;
};

/** Newest first: `at`, then the server's `ord`. */
export const byNewest = (a: NotificationDoc, b: NotificationDoc) => String(b.at ?? "").localeCompare(String(a.at ?? "")) || (b.ord ?? 0) - (a.ord ?? 0);

/** The portal page a notification opens, or "" when it has none (the app's `route` first, then its type). */
export function notificationHref(n: Pick<NotificationDoc, "route" | "type" | "title" | "tag">): string {
  const route = String(n.route ?? "").trim();
  const type = String(n.type ?? "");
  const path = route.split("?")[0]!.replace(/\/+$/, "");
  const id = (prefix: string) => decodeURIComponent(path.slice(prefix.length).split("/")[0] ?? "");
  if (path.startsWith("/messages/thread/")) return `/me/messages?thread=${encodeURIComponent(id("/messages/thread/"))}`;
  if (path.startsWith("/messages/")) return `/me/messages?thread=${encodeURIComponent(id("/messages/"))}`;
  if (path.startsWith("/homework/")) return `/me/assignments/${encodeURIComponent(id("/homework/"))}`;
  if (path.startsWith("/assignments/")) return `/me/assignments/${encodeURIComponent(id("/assignments/"))}`;
  if (path.startsWith("/lesson-plans/")) return "/me/plans";
  switch (path) {
    case "/circulars": case "/notices": return "/me/notices";
    case "/timetable": return type === "substitution" ? "/me/substitutions" : "/me/timetable";
    case "/substitutions": return "/me/substitutions";
    case "/leave-management": return "/me/leave";
    case "/leave-management/students": return "/me/classes";
    case "/classes": return "/me/classes";
    case "/exam-duties": return "/me/duties";
    case "/marks": return "/me/marks";
    // a decided check-in regularization is the teacher's own attendance (Leave & check-in); else class attendance
    case "/attendance": return type === "attendance" && /regulari/i.test(`${n.title ?? ""} ${n.tag ?? ""}`) ? "/me/leave" : "/me/attendance";
    case "/meetings": return "/me/meetings";
    case "/live-classes": case "/live": return "/me/live";
    case "/homework": case "/assignments": return "/me/assignments";
    case "/messages": return "/me/messages";
    case "/resources": return "/me/resources";
  }
  return BY_TYPE[type] ?? "";
}
const BY_TYPE: Record<string, string> = {
  ptm: "/me/meetings", meeting: "/me/meetings", circular: "/me/notices", notice: "/me/notices", event: "/me/notices",
  message: "/me/messages", chat: "/me/messages", homework: "/me/assignments", leave: "/me/leave", substitution: "/me/substitutions",
  live: "/me/live", exam: "/me/duties", lesson: "/me/lesson-plans", assignment: "/me/classes",
};

/** The button label of a target page. */
export function hrefLabel(href: string) {
  const path = href.split("?")[0]!;
  if (path.startsWith("/me/assignments/")) return "Open assignment";
  if (href.startsWith("/me/messages?thread=")) return "Open conversation";
  const labels: Record<string, string> = {
    "/me/notices": "Open notices", "/me/timetable": "Open timetable", "/me/substitutions": "Open substitutions", "/me/leave": "Open leave & check-in",
    "/me/classes": "Open my classes", "/me/duties": "Open exam duties", "/me/marks": "Open marks entry", "/me/attendance": "Open attendance",
    "/me/meetings": "Open parent meetings", "/me/live": "Open live classes", "/me/assignments": "Open assignments", "/me/messages": "Open messages",
    "/me/plans": "Open lesson plans", "/me/lesson-plans": "Open lesson plan reviews", "/me/resources": "Open resources",
  };
  return labels[path] ?? "Open";
}

export const CATEGORY_ORDER = ["Academic", "Duties", "Homework", "Messages"] as const;
export type Filter = "all" | "unread" | string;
/** Filter chips: All, Unread (when any), then the categories present (in the app's order, others after). */
export function filtersOf(rows: NotificationDoc[]) {
  const unread = rows.filter((n) => !n.read).length;
  const present = [...new Set(rows.map((n) => n.category).filter((c): c is string => !!c))];
  const cats = [...CATEGORY_ORDER.filter((c) => present.includes(c)), ...present.filter((c) => !(CATEGORY_ORDER as readonly string[]).includes(c)).sort()];
  return [
    { id: "all", label: "All", count: rows.length },
    ...(unread ? [{ id: "unread", label: "Unread", count: unread }] : []),
    ...cats.map((c) => ({ id: c, label: c, count: rows.filter((n) => n.category === c).length })),
  ];
}
export const applyFilter = (rows: NotificationDoc[], f: Filter) =>
  f === "all" ? rows : f === "unread" ? rows.filter((n) => !n.read) : rows.filter((n) => n.category === f);

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Today / Yesterday / Earlier this week / Older (notifGroup). */
export function groupOf(at: string, now: Date) {
  const t = new Date(at);
  if (isNaN(t.getTime())) return "Older";
  const diff = Math.round((startOfDay(now) - startOfDay(t)) / 864e5);
  return diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : diff < 7 ? "Earlier this week" : "Older";
}
export function grouped(rows: NotificationDoc[], now: Date) {
  const out: { group: string; items: NotificationDoc[] }[] = [];
  for (const n of [...rows].sort(byNewest)) {
    const g = groupOf(String(n.at ?? ""), now);
    const hit = out.find((x) => x.group === g);
    if (hit) hit.items.push(n); else out.push({ group: g, items: [n] });
  }
  return out;
}

/** "now", "10m ago", "2h ago" today; "Yesterday, 4:05 PM"; else "Mon, 24 Nov" (notifAgo / notifDateLabel). */
export function agoLabel(at: string, now: Date) {
  const t = new Date(at);
  if (isNaN(t.getTime())) return "";
  const mins = Math.floor((now.getTime() - t.getTime()) / 60e3);
  const time = t.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  const g = groupOf(at, now);
  if (g === "Today") return mins < 1 ? "now" : mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`;
  if (g === "Yesterday") return `Yesterday, ${time}`;
  return t.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

/** Tone of a notification type (notification_style.dart notifStyle). */
export function toneOf(type: string): "warning" | "brand" | "purple" | "neutral" | "success" | "danger" {
  switch (type) {
    case "leave": case "substitution": return "warning";
    case "homework": case "circular": case "notice": case "assignment": return "brand";
    case "exam": case "meeting": case "ptm": case "lesson": return "purple";
    case "attendance": case "event": return "success";
    case "live": return "danger";
    default: return "neutral";
  }
}
