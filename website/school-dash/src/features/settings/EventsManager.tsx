"use client";
// Settings → Academic Calendar → Events: the school's events of the year (Sports Day, Annual Day, an exhibition…), in
// one list month by month. They are the school's calendar events (`calendar_events`, published), the same ones the
// Academic Calendar page adds, so they show on every calendar and in the apps. An event is for the whole school or for
// one set of grades (an academic hierarchy).
import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { MONTHS, type CalEvent, type CatId } from "@/features/dashboard/data";
import type { AcademicHierarchy } from "./academicStructure";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
const SCHOOL = "school";
const SUGGESTIONS = ["Sports Day", "Annual Day", "Arts Festival", "Science Exhibition", "Founders' Day", "School Trip", "Parent-Teacher Meeting", "Graduation Day"];
const TYPES: { id: CatId; label: string }[] = [{ id: "sports", label: "Sports or celebration" }, { id: "ptm", label: "Parents' meeting" }, { id: "deadline", label: "Deadline" }];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

type Draft = { id: string | null; title: string; start: string; end: string; category: CatId; scope: string; notifyApp: boolean; remindApp: boolean };
const blank = (): Draft => ({ id: null, title: "", start: "", end: "", category: "sports", scope: SCHOOL, notifyApp: false, remindApp: true });
const lastDay = (e: { start: string; end?: string }) => (e.end && e.end > e.start ? e.end : e.start);
const days = (e: { start: string; end?: string }) => Math.round((Date.parse(lastDay(e) + "T12:00:00Z") - Date.parse(e.start + "T12:00:00Z")) / 86_400_000) + 1;
const weekday = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
const sameGrades = (a: string[], b: string[]) => a.length === b.length && a.every((g) => b.includes(g));

type Col = {
  rows: CalEvent[];
  create: (doc: Omit<CalEvent, "id">) => Promise<unknown>;
  update: (id: string, patch: Partial<CalEvent>) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
};

/** The events to list: on the calendar (published) and dated. */
export const listedEvents = (rows: CalEvent[]) => rows.filter((e) => e.status === "published" && ISO.test(e.start ?? "") && !(e as { deleted?: boolean }).deleted);

export function EventsManager({ events, hierarchies, grades, year }: {
  events: Col; hierarchies: AcademicHierarchy[]; grades: (h: AcademicHierarchy) => string; year: { start: string; end: string } | null;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Draft | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const rows = listedEvents(events.rows).sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
  /** the hierarchy an event's grades are exactly, else none */
  const scopeOf = (e: CalEvent) => (e.grades?.length ? hierarchies.find((h) => sameGrades(h.grades, e.grades))?.id ?? "" : SCHOOL);
  const forWhom = (e: CalEvent) => { const s = scopeOf(e); return s === SCHOOL ? "Whole school" : hierarchies.find((h) => h.id === s)?.name ?? `Grade${e.grades.length === 1 ? "" : "s"} ${e.grades.join(", ")}`; };
  const months: { name: string; rows: CalEvent[] }[] = [];
  for (const r of rows) {
    const name = `${MONTHS[Number(r.start.slice(5, 7)) - 1]} ${r.start.slice(0, 4)}`;
    const last = months[months.length - 1];
    if (last?.name === name) last.rows.push(r); else months.push({ name, rows: [r] });
  }
  const edit = (patch: Partial<Draft>) => { setForm((f) => (f ? { ...f, ...patch } : f)); setProblem(""); };
  const open = (d: Draft) => { setForm(d); setProblem(""); setRemoving(null); };

  const submit = async () => {
    if (!form) return;
    const title = form.title.trim();
    if (!title) return setProblem("Enter the event's name");
    if (!form.start) return setProblem("Enter the event's date");
    if (form.end && form.end < form.start) return setProblem("The last day cannot be before the first day");
    if (year && (form.start < year.start || (form.end || form.start) > year.end)) return setProblem(`The event must be within the academic year (${fmtDate(year.start)} – ${fmtDate(year.end)})`);
    const existing = form.id ? events.rows.find((e) => e.id === form.id) : undefined;
    // an event for grades that are no one hierarchy keeps its grades unless another audience is chosen
    const grades = form.scope === SCHOOL ? [] : form.scope ? hierarchies.find((h) => h.id === form.scope)?.grades ?? [] : existing?.grades ?? [];
    const dates = { title, category: form.category, start: form.start, end: form.end && form.end > form.start ? form.end : form.start, grades, remindApp: form.remindApp };
    setBusy(true);
    try {
      if (existing) await events.update(existing.id, dates);
      else await events.create({ ...dates, term: "", allDay: true, startTime: "", endTime: "", venue: "", lead: "", desc: "", instructional: true, notifyApp: form.notifyApp, notifyWhatsapp: false, status: "published" });
      toast(`${title} ${existing ? "saved" : "added to the calendar"}`);
      setForm(null);
    } catch (cause) { setProblem("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };
  const remove = async (e: CalEvent) => {
    setBusy(true);
    try { await events.remove(e.id); toast(`${e.title} removed`); setRemoving(null); }
    catch (cause) { toast("Could not remove: " + errText(cause), "error"); } finally { setBusy(false); }
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-on-surface-variant">{rows.length ? `${rows.length} event${rows.length === 1 ? "" : "s"} this year` : "Sports Day, Annual Day, exhibitions, trips: for the whole school or for some grades."}</p>
      {!form && <Button onClick={() => open(blank())}><Plus size={16} />Add event</Button>}
    </div>

    {form && <section aria-label={form.id ? "Change event" : "New event"} className="space-y-3 rounded-xl border border-secondary/40 bg-info-container/20 p-4">
      <div className="flex items-center justify-between"><p className="font-semibold">{form.id ? `Change ${form.title || "event"}` : "New event"}</p>
        <Button size="sm" variant="ghost" aria-label="Close" onClick={() => setForm(null)}><X size={14} /></Button></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Event name"><Input list="event-names" placeholder="e.g. Sports Day" value={form.title} onChange={(e) => edit({ title: e.target.value })} /></Field>
        <datalist id="event-names">{SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
        <Field label="First day"><Input type="date" value={form.start} min={year?.start} max={year?.end} onChange={(e) => edit({ start: e.target.value })} /></Field>
        <Field label="Last day" hint="Empty for one day"><Input type="date" value={form.end} min={form.start || year?.start} max={year?.end} onChange={(e) => edit({ end: e.target.value })} /></Field>
        <Field label="Type"><Select value={form.category} onChange={(e) => edit({ category: e.target.value as CatId })}>
          {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </Select></Field>
        <Field label="For"><Select value={form.scope} onChange={(e) => edit({ scope: e.target.value })}>
          <option value={SCHOOL}>Whole school</option>
          {hierarchies.map((h) => <option key={h.id} value={h.id}>{h.name} ({grades(h)})</option>)}
          {form.scope === "" && <option value="">Chosen grades (unchanged)</option>}
        </Select></Field>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {!form.id && <label className="flex items-center gap-2"><Checkbox checked={form.notifyApp} onChange={(e) => edit({ notifyApp: e.target.checked })} />Tell parents and staff in the app now</label>}
        <label className="flex items-center gap-2"><Checkbox checked={form.remindApp} onChange={(e) => edit({ remindApp: e.target.checked })} />Remind them in the app 2 days before</label>
      </div>
      {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
      <div className="flex gap-2">
        <Button disabled={busy} onClick={submit}>{busy ? "Saving…" : form.id ? "Save event" : "Add event"}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
      </div>
    </section>}

    {!rows.length && !form && <div className="rounded-xl border border-dashed border-outline-variant p-8 text-center">
      <p className="font-medium">No events yet</p>
      <p className="mt-1 text-sm text-on-surface-variant">Add the year&apos;s events, like Sports Day; they show on the calendar above and in the apps.</p>
    </div>}

    {months.map((m) => <div key={m.name} className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">{m.name}</p>
      <ul className="divide-y divide-outline-variant/50 overflow-hidden rounded-xl border border-outline-variant/60">{m.rows.map((r) => {
        const n = days(r);
        return <li key={r.id} aria-label={`${r.title} event`} className="flex flex-wrap items-center gap-3 p-3">
          <div className="grid w-14 shrink-0 place-items-center rounded-lg bg-[#EDE5FF] py-1 text-[#6D3FD6]">
            <span className="text-[10px] font-semibold uppercase">{weekday(r.start)}</span>
            <span className="text-lg font-bold leading-none">{Number(r.start.slice(8, 10))}</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{r.title}</p>
            <p className="text-sm text-on-surface-variant">{n > 1 ? `${fmtDate(r.start)} – ${fmtDate(lastDay(r))} · ${n} days` : fmtDate(r.start)}</p>
          </div>
          <Badge tone={scopeOf(r) === SCHOOL ? "info" : "warning"}>{forWhom(r)}</Badge>
          {removing === r.id
            ? <span className="flex gap-1"><Button size="sm" variant="ghost" className="text-error" disabled={busy} onClick={() => remove(r)}>Yes, remove</Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Keep</Button></span>
            : <span className={cn("flex gap-1", form && "invisible")}>
              <Button size="sm" variant="ghost" aria-label={`Change ${r.title}`} onClick={() => open({ id: r.id, title: r.title, start: r.start, end: lastDay(r) > r.start ? lastDay(r) : "", category: TYPES.some((t) => t.id === r.category) ? r.category : "sports", scope: scopeOf(r), notifyApp: false, remindApp: r.remindApp ?? false })}><Pencil size={14} /></Button>
              <Button size="sm" variant="ghost" aria-label={`Remove ${r.title}`} onClick={() => setRemoving(r.id)}><Trash2 size={14} className="text-error" /></Button>
            </span>}
        </li>;
      })}</ul>
    </div>)}
  </div>;
}
