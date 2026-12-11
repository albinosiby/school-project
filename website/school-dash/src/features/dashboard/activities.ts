// Everything dated that people add during the year, as things on the Academic Calendar: the office's events
// (`calendar_events`, published), the class meetings teachers schedule with parents (`pm_meetings`) and the live classes
// (`live_classes`). Drafts, cancelled and deleted ones are left out. The year's own dates (terms, exams, holidays) come
// from Settings (settings/schoolYear.ts).
import { useMemo } from "react";
import { useCollection } from "@/lib/useCollection";
import type { CalendarEntry } from "@/features/settings/academicStructure";
import { useEvents, type CalEvent } from "./data";

type ClassLite = { id: string; grade?: string; section?: string };
type MeetingLite = { id: string; title?: string; classId?: string; category?: string; date?: string; time?: string; status?: string; deleted?: boolean };
type LiveLite = { id: string; title?: string; subject?: string; classId?: string; date?: string; time?: string; status?: string; deleted?: boolean };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const t12 = (t?: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(t ?? ""); if (!m) return ""; const h = Number(m[1]); return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ") || undefined;

/** An event added by the office. */
export const eventEntry = (e: CalEvent): CalendarEntry => ({ start: e.start, end: e.end && e.end !== e.start ? e.end : "", kind: "event", label: e.title, key: `ev:${e.id}`,
  tag: e.grades?.length ? `Grade${e.grades.length === 1 ? "" : "s"} ${e.grades.join(", ")}` : undefined });
/** A class meeting a teacher scheduled with the parents (not a draft). */
export const meetingEntry = (m: MeetingLite, cls: string): CalendarEntry | null =>
  (m.deleted === true || !ISO.test(m.date ?? "") || /draft|cancel/i.test(m.status ?? "") ? null
    : { start: m.date!, end: "", kind: "meeting", label: m.title?.trim() || m.category || "Parent-teacher meeting", key: `pm:${m.id}`, tag: join(cls, t12(m.time)) });
/** A live class that is scheduled or was held. */
export const liveEntry = (c: LiveLite, cls: string): CalendarEntry | null =>
  (c.deleted === true || !ISO.test(c.date ?? "") || /draft|cancel/i.test(c.status ?? "") ? null
    : { start: c.date!, end: "", kind: "live", label: c.title?.trim() || c.subject || "Live class", key: `lc:${c.id}`, tag: join(cls, t12(c.time)) });

export function useCalendarActivities(): { ready: boolean; entries: CalendarEntry[] } {
  const events = useEvents();
  const meetings = useCollection<MeetingLite>("pm_meetings");
  const live = useCollection<LiveLite>("live_classes");
  const classes = useCollection<ClassLite>("classes");
  const entries = useMemo(() => {
    const name = (id?: string) => { const c = classes.rows.find((x) => x.id === id); return c?.grade ? `${c.grade}-${c.section ?? ""}`.replace(/-$/, "") : (id ?? "").replace(/^cls_/, ""); };
    return [
      ...events.rows.filter((e) => e.status === "published" && ISO.test(e.start ?? "")).map(eventEntry),
      ...meetings.rows.map((m) => meetingEntry(m, name(m.classId))),
      ...live.rows.map((c) => liveEntry(c, name(c.classId))),
    ].filter((e): e is CalendarEntry => !!e).sort((a, b) => a.start.localeCompare(b.start));
  }, [events.rows, meetings.rows, live.rows, classes.rows]);
  return { ready: events.ready && meetings.ready && live.ready, entries };
}
