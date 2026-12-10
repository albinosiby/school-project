"use client";
// Settings → Academic Calendar → Terms & exams: for each academic hierarchy (a set of grades), the dates of its terms
// (or semesters) and of each exam sitting (Internal exam 1, 2…, Term exam 1…). `TermDatesCard` shows them; Edit dates
// opens `AcademicCalendarEditor`, one card per term with its exams inside. Saved as the hierarchy's `calendar`
// (academicStructure.ts); its holidays are kept as they are (they are managed under Holidays).
import { useState } from "react";
import { CalendarRange, Check, Pencil, Save, X } from "lucide-react";
import { Badge, Button, Input, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import {
  calendarError, cleanCalendar, hierarchySittings, spanEnd,
  type AcademicHierarchy, type DateSpan, type HierarchyCalendar,
} from "./academicStructure";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
const NO_SPAN: DateSpan = { start: "", end: "" };
const EMPTY: HierarchyCalendar = { periods: {}, exams: {}, holidays: [] };

/** "12 Jun 2026" or "12 Jun 2026 – 14 Jun 2026" */
export const spanText = (s: DateSpan) => (s.end && s.end !== s.start ? `${fmtDate(s.start)} – ${fmtDate(s.end)}` : fmtDate(s.start));
const dayCount = (s: DateSpan) => Math.round((Date.parse(spanEnd(s) + "T12:00:00Z") - Date.parse(s.start + "T12:00:00Z")) / 86_400_000) + 1;
const length = (s: DateSpan) => { const n = dayCount(s); return n >= 14 ? `${Math.round(n / 7)} weeks` : `${n} day${n === 1 ? "" : "s"}`; };

/** the days of a span that are not off (weekly off or holiday), and those that are */
const workDays = (s: DateSpan, isOff: (iso: string) => boolean) => {
  let work = 0, off = 0;
  for (let t = Date.parse(s.start + "T12:00:00Z"), end = Date.parse(spanEnd(s) + "T12:00:00Z"); t <= end; t += 86_400_000) {
    if (isOff(new Date(t).toISOString().slice(0, 10))) off++; else work++;
  }
  return { work, off };
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

type Col = { update: (id: string, patch: Record<string, unknown>) => Promise<unknown> };

/** A hierarchy's term and exam dates at a glance, with Edit dates. */
export function TermDatesCard({ h, grades, onEdit, disabled }: { h: AcademicHierarchy; grades: string; onEdit: () => void; disabled?: boolean }) {
  const c = h.calendar ?? EMPTY;
  const sittings = hierarchySittings(h);
  const datedTerms = h.periods.filter((p) => c.periods[p.id]?.start).length;
  const datedExams = sittings.filter((k) => c.exams[k.key]?.start).length;
  const any = datedTerms + datedExams > 0;
  const done = h.periods.length > 0 && datedTerms === h.periods.length && datedExams === sittings.length;
  const word = h.periodLabel.toLowerCase();
  return <article aria-label={`${h.name} calendar`} className="overflow-hidden rounded-xl border border-outline-variant/60">
    <header className="flex flex-wrap items-center gap-3 bg-surface-container-low p-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{h.name}
          {done ? <Badge tone="success">All dated</Badge> : <Badge tone="warning">{any ? "Partly dated" : "Not dated"}</Badge>}</p>
        <p className="text-sm text-on-surface-variant">{grades} · {datedTerms} of {h.periods.length} {word}s and {datedExams} of {sittings.length} exams dated</p>
      </div>
      <Button size="sm" variant={any ? "outline" : "primary"} disabled={disabled} aria-label={`${h.name} academic calendar`} onClick={onEdit}>
        <Pencil size={14} />{any ? "Edit dates" : "Set dates"}</Button>
    </header>
    <ul className="divide-y divide-outline-variant/50">{h.periods.map((p) => {
      const s = c.periods[p.id];
      const own = sittings.filter((k) => k.termId === p.id);
      return <li key={p.id} className="grid gap-2 p-3 sm:grid-cols-[12rem_1fr]">
        <div><p className="font-medium">{p.name}</p>
          <p className="text-sm text-on-surface-variant">{s?.start ? `${fmtDate(s.start)} – ${fmtDate(spanEnd(s))}` : "No dates yet"}</p>
          {s?.start && s.end && <p className="text-xs text-outline">{length(s)}</p>}</div>
        <div className="flex flex-wrap content-start gap-2">{own.map((k) => {
          const e = c.exams[k.key];
          return <span key={k.key} className={cn("rounded-lg border px-2 py-1 text-xs", e?.start ? "border-warning/50 bg-warning-container/40" : "border-dashed border-outline-variant text-on-surface-variant")}>
            <span className="font-medium">{k.name}</span> · {e?.start ? spanText(e) : "no date"}</span>;
        })}{!own.length && <span className="text-sm text-on-surface-variant">No exams</span>}</div>
      </li>;
    })}</ul>
  </article>;
}

/** Edit a hierarchy's term and exam dates: one card per term, its exams inside. */
export function AcademicCalendarEditor({ h, grades, year, col, onClose, isOff = () => false }: {
  h: AcademicHierarchy; grades: string; year: { start: string; end: string } | null; col: Col; onClose: () => void;
  /** a weekly off or holiday of these grades: not counted as an exam or working day */
  isOff?: (iso: string) => boolean;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<HierarchyCalendar>(h.calendar ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const sittings = hierarchySittings(h);
  const edit = (next: HierarchyCalendar) => { setDraft(next); setProblem(""); };
  const setPeriod = (id: string, patch: Partial<DateSpan>) => edit({ ...draft, periods: { ...draft.periods, [id]: { ...(draft.periods[id] ?? NO_SPAN), ...patch } } });
  const setExam = (key: string, patch: Partial<DateSpan>) => edit({ ...draft, exams: { ...draft.exams, [key]: { ...(draft.exams[key] ?? NO_SPAN), ...patch } } });

  const save = async () => {
    const error = calendarError(h, draft, year);
    if (error) return setProblem(error);
    setBusy(true);
    try {
      await col.update(h.id, { calendar: cleanCalendar(draft) });
      toast(`${h.name} dates saved`);
      onClose();
    } catch (cause) { setProblem("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };

  const date = (label: string, value: string, onChange: (v: string) => void, min?: string, max?: string) =>
    <Input aria-label={label} type="date" className="w-40" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} />;

  return <section aria-label={`${h.name} academic calendar`} className="overflow-hidden rounded-xl border border-secondary/50">
    <header className="flex flex-wrap items-start justify-between gap-2 bg-info-container/30 p-4">
      <div><h4 className="flex items-center gap-2 font-semibold"><CalendarRange size={16} className="text-secondary" />{h.name}: {h.periodLabel.toLowerCase()} and exam dates</h4>
        <p className="text-sm text-on-surface-variant">For {grades}.{year ? ` The academic year runs ${fmtDate(year.start)} – ${fmtDate(year.end)}.` : ""} Leave an exam&apos;s last day empty for a one-day exam. Lengths count working days only: weekly offs and holidays are left out.</p></div>
      <Button size="sm" variant="ghost" aria-label="Close calendar" onClick={onClose}><X size={14} /></Button>
    </header>

    <div className="space-y-4 p-4">{h.periods.map((p, i) => {
      const s = draft.periods[p.id] ?? NO_SPAN;
      const own = sittings.filter((k) => k.termId === p.id);
      const min = s.start || year?.start, max = s.end || year?.end;
      const dated = !!(s.start && s.end);
      return <div key={p.id} role="group" aria-label={`${p.name} dates`} className="rounded-xl border border-outline-variant/60">
        <div className="flex flex-wrap items-center gap-3 border-b border-outline-variant/60 p-3">
          <span className={cn("grid size-7 place-items-center rounded-full text-xs font-bold", dated ? "bg-success-container text-success" : "bg-surface-container text-on-surface-variant")}>
            {dated ? <Check size={14} /> : i + 1}</span>
          <p className="w-28 font-semibold">{p.name}</p>
          {date(`${p.name} first day`, s.start, (start) => setPeriod(p.id, { start }), year?.start, year?.end)}
          <span className="text-sm text-on-surface-variant">to</span>
          {date(`${p.name} last day`, s.end, (end) => setPeriod(p.id, { end }), s.start || year?.start, year?.end)}
          {dated && s.end >= s.start && <span className="text-sm text-on-surface-variant">{length(s)} · {plural(workDays(s, isOff).work, "working day")}</span>}
        </div>
        {own.length ? <div role="group" aria-label={`${p.name} exam dates`} className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr>
            <th className="px-3 py-2">Exam</th><th className="px-3 py-2">First day</th><th className="px-3 py-2">Last day</th><th className="px-3 py-2">Length</th>
          </tr></thead>
          <tbody>{own.map((k) => {
            const e = draft.exams[k.key] ?? NO_SPAN;
            return <tr key={k.key} className="border-t border-outline-variant/50">
              <td className="px-3 py-2 font-medium">{k.name}</td>
              <td className="px-3 py-2">{date(`${k.name} first day`, e.start, (start) => setExam(k.key, { start }), min, max)}</td>
              <td className="px-3 py-2">{date(`${k.name} last day`, e.end, (end) => setExam(k.key, { end }), e.start || min, max)}</td>
              <td className="px-3 py-2 text-on-surface-variant">{e.start && spanEnd(e) >= e.start ? (() => {
                const { work, off } = workDays(e, isOff);
                return <><span className="font-medium text-on-surface">{plural(work, "day")}</span>{off > 0 && <span className="block text-xs">{off} off not counted</span>}</>;
              })() : "—"}</td>
            </tr>;
          })}</tbody>
        </table></div> : <p className="p-3 text-sm text-on-surface-variant">No exams in this {h.periodLabel.toLowerCase()}.</p>}
      </div>;
    })}</div>

    <footer className="flex flex-wrap items-center gap-2 border-t border-outline-variant/60 p-4">
      {problem && <p role="alert" className="w-full text-sm text-error">{problem}</p>}
      <Button disabled={busy} onClick={save}><Save size={16} />{busy ? "Saving…" : "Save dates"}</Button>
      <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
    </footer>
  </section>;
}
