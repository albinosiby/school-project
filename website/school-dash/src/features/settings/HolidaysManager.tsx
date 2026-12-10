"use client";
// Settings → Academic Calendar → Holidays: every holiday in one list, month by month, whether it is for the whole
// school (`set_config/academic_calendar.holidays`) or for one set of grades (its hierarchy's `calendar.holidays`).
// One form adds or changes a holiday; each change is saved at once.
import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge, Button, Field, Input, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { MONTHS } from "@/features/dashboard/data";
import { calendarError, spanEnd, type AcademicHierarchy, type Holiday } from "./academicStructure";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
export const SCHOOL = "school";
const SUGGESTIONS = ["Republic Day", "Independence Day", "Gandhi Jayanti", "Onam vacation", "Diwali", "Christmas vacation", "Summer vacation", "Mid-term break"];
let seq = 0;
const newId = () => `hol${Date.now().toString(36)}${(seq++).toString(36)}`;

type Row = Holiday & { scope: string };
type Draft = { id: string | null; scope: string; name: string; start: string; end: string; from: string | null };
const blank = (scope = SCHOOL): Draft => ({ id: null, scope, name: "", start: "", end: "", from: null });
const days = (h: Holiday) => Math.round((Date.parse(spanEnd(h) + "T12:00:00Z") - Date.parse(h.start + "T12:00:00Z")) / 86_400_000) + 1;
const weekday = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });

export function HolidaysManager({ school, hierarchies, grades, year, onSave }: {
  school: Holiday[]; hierarchies: AcademicHierarchy[]; grades: (h: AcademicHierarchy) => string;
  year: { start: string; end: string } | null;
  /** saves the whole holiday list of one scope: the school, or a hierarchy (by id) */
  onSave: (scope: string, holidays: Holiday[]) => Promise<unknown>;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Draft | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const listOf = (scope: string) => (scope === SCHOOL ? school : hierarchies.find((h) => h.id === scope)?.calendar?.holidays ?? []);
  const scopeName = (scope: string) => (scope === SCHOOL ? "Whole school" : hierarchies.find((h) => h.id === scope)?.name ?? "Grades");
  const rows: Row[] = [...school.map((h) => ({ ...h, scope: SCHOOL })), ...hierarchies.flatMap((x) => (x.calendar?.holidays ?? []).map((h) => ({ ...h, scope: x.id })))]
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  const months: { name: string; rows: Row[] }[] = [];
  for (const r of rows) {
    const name = r.start ? `${MONTHS[Number(r.start.slice(5, 7)) - 1]} ${r.start.slice(0, 4)}` : "No date";
    const last = months[months.length - 1];
    if (last?.name === name) last.rows.push(r); else months.push({ name, rows: [r] });
  }

  const submit = async () => {
    if (!form) return;
    const holiday: Holiday = { id: form.id ?? newId(), name: form.name.trim(), start: form.start, end: form.end && form.end !== form.start ? form.end : "" };
    const target = [...listOf(form.scope).filter((h) => h.id !== holiday.id), holiday];
    const error = calendarError({ periods: [], periodLabel: "Term" }, { periods: {}, exams: {}, holidays: [holiday] }, year);
    if (error) return setProblem(error);
    setBusy(true);
    try {
      await onSave(form.scope, target);
      // moved to another set of grades: take it out of the old list
      if (form.from && form.from !== form.scope) await onSave(form.from, listOf(form.from).filter((h) => h.id !== holiday.id));
      toast(`${holiday.name} ${form.id ? "saved" : "added"}`);
      setForm(null);
    } catch (cause) { setProblem("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };
  const remove = async (r: Row) => {
    setBusy(true);
    try { await onSave(r.scope, listOf(r.scope).filter((h) => h.id !== r.id)); toast(`${r.name} removed`); setRemoving(null); }
    catch (cause) { toast("Could not remove: " + errText(cause), "error"); } finally { setBusy(false); }
  };
  const open = (d: Draft) => { setForm(d); setProblem(""); setRemoving(null); };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-on-surface-variant">{rows.length ? `${rows.length} holiday${rows.length === 1 ? "" : "s"} · ${rows.reduce((n, r) => n + (r.start ? days(r) : 0), 0)} days in all` : "Festivals, vacations and national holidays: for the whole school, or only some grades."}</p>
      {!form && <Button onClick={() => open(blank())}><Plus size={16} />Add holiday</Button>}
    </div>

    {form && <section aria-label={form.id ? "Change holiday" : "New holiday"} className="space-y-3 rounded-xl border border-secondary/40 bg-info-container/20 p-4">
      <div className="flex items-center justify-between"><p className="font-semibold">{form.id ? `Change ${form.name || "holiday"}` : "New holiday"}</p>
        <Button size="sm" variant="ghost" aria-label="Close" onClick={() => setForm(null)}><X size={14} /></Button></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Holiday name"><Input list="holiday-names" placeholder="e.g. Onam vacation" value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setProblem(""); }} /></Field>
        <datalist id="holiday-names">{SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
        <Field label="First day"><Input type="date" value={form.start} min={year?.start} max={year?.end} onChange={(e) => { setForm({ ...form, start: e.target.value }); setProblem(""); }} /></Field>
        <Field label="Last day" hint="Empty for one day"><Input type="date" value={form.end} min={form.start || year?.start} max={year?.end} onChange={(e) => { setForm({ ...form, end: e.target.value }); setProblem(""); }} /></Field>
        <Field label="For"><Select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
          <option value={SCHOOL}>Whole school</option>
          {hierarchies.map((h) => <option key={h.id} value={h.id}>{h.name} ({grades(h)})</option>)}
        </Select></Field>
      </div>
      {form.start && <p className="text-sm text-on-surface-variant">{days({ id: "", name: "", start: form.start, end: form.end })} day{days({ id: "", name: "", start: form.start, end: form.end }) === 1 ? "" : "s"}, for {form.scope === SCHOOL ? "every grade" : `${scopeName(form.scope)} only`}.</p>}
      {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
      <div className="flex gap-2">
        <Button disabled={busy} onClick={submit}>{busy ? "Saving…" : form.id ? "Save holiday" : "Add holiday"}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
      </div>
    </section>}

    {!rows.length && !form && <div className="rounded-xl border border-dashed border-outline-variant p-8 text-center">
      <p className="font-medium">No holidays yet</p>
      <p className="mt-1 text-sm text-on-surface-variant">Add the school&apos;s festivals and vacations; they show on the calendar above.</p>
    </div>}

    {months.map((m) => <div key={m.name} className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">{m.name}</p>
      <ul className="divide-y divide-outline-variant/50 overflow-hidden rounded-xl border border-outline-variant/60">{m.rows.map((r) => {
        const n = r.start ? days(r) : 0;
        return <li key={r.scope + r.id} aria-label={`${r.name} holiday`} className="flex flex-wrap items-center gap-3 p-3">
          <div className="grid w-14 shrink-0 place-items-center rounded-lg bg-success-container py-1 text-success">
            <span className="text-[10px] font-semibold uppercase">{r.start ? weekday(r.start) : "—"}</span>
            <span className="text-lg font-bold leading-none">{r.start ? Number(r.start.slice(8, 10)) : "?"}</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{r.name}</p>
            <p className="text-sm text-on-surface-variant">{r.start ? (r.end ? `${fmtDate(r.start)} – ${fmtDate(r.end)}` : fmtDate(r.start)) : "No date"}{n > 1 ? ` · ${n} days` : ""}</p>
          </div>
          <Badge tone={r.scope === SCHOOL ? "info" : "warning"}>{r.scope === SCHOOL ? "Whole school" : scopeName(r.scope)}</Badge>
          {removing === r.scope + r.id
            ? <span className="flex gap-1"><Button size="sm" variant="ghost" className="text-error" disabled={busy} onClick={() => remove(r)}>Yes, remove</Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Keep</Button></span>
            : <span className={cn("flex gap-1", form && "invisible")}>
              <Button size="sm" variant="ghost" aria-label={`Change ${r.name}`} onClick={() => open({ id: r.id, scope: r.scope, name: r.name, start: r.start, end: r.end, from: r.scope })}><Pencil size={14} /></Button>
              <Button size="sm" variant="ghost" aria-label={`Remove ${r.name}`} onClick={() => setRemoving(r.scope + r.id)}><Trash2 size={14} className="text-error" /></Button>
            </span>}
        </li>;
      })}</ul>
    </div>)}
  </div>;
}
