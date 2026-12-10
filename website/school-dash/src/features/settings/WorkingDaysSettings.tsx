"use client";
// Settings → Academic Calendar → Working days: which weekdays are off, for the whole school and, where they differ, for
// a set of grades (an academic hierarchy). Each weekday is working, off every week, or off on some weeks of the month
// (e.g. the 2nd & 4th Saturday). See academicStructure.ts (WeeklyOff).
import { useState } from "react";
import { Save } from "lucide-react";
import { Badge, Button, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { WEEK_ORDER, WEEKDAYS, weeklyOffSummary, type AcademicHierarchy, type WeeklyOff } from "./academicStructure";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
const ORD = ["1st", "2nd", "3rd", "4th", "5th"];
type Mode = "work" | "all" | "some";
const modeOf = (rule?: "all" | number[]): Mode => (rule === "all" ? "all" : Array.isArray(rule) && rule.length ? "some" : "work");

/** The week as seven day cards: each working, off every week, or off on chosen weeks of the month. */
export function WeeklyOffEditor({ value, onChange, label }: { value: WeeklyOff; onChange: (next: WeeklyOff) => void; label: string }) {
  // a day set to "some weeks" keeps its week buttons even while none is chosen
  const [some, setSome] = useState(() => new Set(Object.entries(value).filter(([, r]) => Array.isArray(r)).map(([d]) => Number(d))));
  const set = (d: number, rule: "all" | number[] | null) => {
    const next = { ...value };
    if (rule === null || (Array.isArray(rule) && !rule.length)) delete next[String(d)]; else next[String(d)] = rule.length === 5 ? "all" : rule;
    onChange(next);
  };
  const choose = (d: number, m: Mode) => {
    setSome((prev) => { const next = new Set(prev); if (m === "some") next.add(d); else next.delete(d); return next; });
    set(d, m === "work" ? null : m === "all" ? "all" : [2, 4]);
  };
  return <div role="group" aria-label={label} className="grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
    {WEEK_ORDER.map((d) => {
      const rule = value[String(d)];
      const mode: Mode = rule === undefined && some.has(d) ? "some" : modeOf(rule);
      const weeks = Array.isArray(rule) ? rule : [];
      return <div key={d} className={cn("flex flex-col gap-2 rounded-xl border p-2.5 transition-colors",
        mode === "work" ? "border-outline-variant/60 bg-surface" : mode === "all" ? "border-outline-variant bg-surface-container" : "border-secondary/50 bg-info-container/30")}>
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">{WEEKDAYS[d]!.slice(0, 3)}</span>
          <span className={cn("text-[11px] font-medium", mode === "work" ? "text-success" : mode === "all" ? "text-on-surface-variant" : "text-secondary")}>
            {mode === "work" ? "Working" : mode === "all" ? "Closed" : weeks.length ? `${weeks.map((n) => ORD[n - 1]).join(", ")} off` : "Pick weeks"}</span>
        </div>
        <div role="radiogroup" aria-label={`${WEEKDAYS[d]}`} className="grid grid-cols-3 overflow-hidden rounded-lg border border-outline-variant/60 text-[11px]">
          {([["work", "Work"], ["all", "Off"], ["some", "Some"]] as const).map(([m, text]) => <button key={m} type="button" role="radio" aria-checked={mode === m}
            aria-label={`${WEEKDAYS[d]}: ${m === "work" ? "working day" : m === "all" ? "off every week" : "off on some weeks"}`} onClick={() => choose(d, m)}
            className={cn("py-1 font-medium", mode === m ? "bg-secondary text-on-secondary" : "bg-surface text-on-surface-variant hover:bg-surface-container-low")}>{text}</button>)}
        </div>
        {mode === "some" && <div className="flex flex-wrap gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={weeks.includes(n)}
          aria-label={`${ORD[n - 1]} ${WEEKDAYS[d]} off`} onClick={() => set(d, weeks.includes(n) ? weeks.filter((w) => w !== n) : [...weeks, n].sort())}
          className={cn("rounded-full border px-2 py-0.5 text-xs", weeks.includes(n) ? "border-secondary bg-secondary font-semibold text-on-secondary" : "border-outline-variant bg-surface text-on-surface-variant hover:border-secondary")}>{ORD[n - 1]}</button>)}</div>}
      </div>;
    })}
  </div>;
}

/** The school's working days, and each hierarchy's where they differ. */
export function WorkingDaysSettings({ school, fromText, hierarchies, grades, onSaveSchool, onSaveHierarchy }: {
  school: WeeklyOff; fromText: boolean; hierarchies: AcademicHierarchy[]; grades: (h: AcademicHierarchy) => string;
  onSaveSchool: (off: WeeklyOff) => Promise<unknown>; onSaveHierarchy: (h: AcademicHierarchy, off: WeeklyOff | null) => Promise<unknown>;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState(school);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true); setError("");
    try { await onSaveSchool(draft); setDirty(false); toast("Working days saved"); }
    catch (cause) { setError("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };
  return <div aria-label="Working days" className="space-y-5">
    <p className="text-sm text-on-surface-variant">Which days of the week the school is closed: every week (such as Sunday), or only some weeks of the month (such as the 2nd &amp; 4th Saturday). A set of grades can have its own.</p>

    <div className="space-y-2">
      <p className="text-sm font-semibold">Whole school {fromText && !dirty && <Badge tone="info" className="ml-1">From the working week in Regional settings</Badge>}</p>
      <WeeklyOffEditor label="Working days of the whole school" value={draft} onChange={(next) => { setDraft(next); setDirty(true); }} />
      <p className="text-sm text-on-surface-variant" aria-live="polite">{weeklyOffSummary(draft)}.</p>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <Button disabled={busy || !dirty} onClick={save}><Save size={16} />{busy ? "Saving…" : "Save working days"}</Button>
    </div>

    {hierarchies.length > 0 && <div className="space-y-2 border-t border-outline-variant/60 pt-4">
      <p className="text-sm font-semibold">By academic hierarchy</p>
      <ul className="space-y-2">{hierarchies.map((h) => <HierarchyWorkingDays key={h.id + JSON.stringify(h.weeklyOff ?? null)} h={h} grades={grades(h)} school={school} onSave={(off) => onSaveHierarchy(h, off)} />)}</ul>
    </div>}
  </div>;
}

function HierarchyWorkingDays({ h, grades, school, onSave }: { h: AcademicHierarchy; grades: string; school: WeeklyOff; onSave: (off: WeeklyOff | null) => Promise<unknown> }) {
  const toast = useToast();
  const [own, setOwn] = useState<WeeklyOff | null>(h.weeklyOff ?? null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true); setError("");
    try { await onSave(own); setDirty(false); toast(`${h.name} working days saved`); }
    catch (cause) { setError("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };
  return <li aria-label={`${h.name} working days`} className="space-y-2 rounded-lg bg-surface-container-low p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm"><span className="font-semibold">{h.name}</span> <span className="text-on-surface-variant">· {grades}</span></p>
      <Select aria-label={`${h.name} follows`} className="w-56" value={own ? "own" : "school"}
        onChange={(e) => { setOwn(e.target.value === "own" ? { ...school } : null); setDirty(true); }}>
        <option value="school">Same as the whole school</option>
        <option value="own">Its own working days</option>
      </Select>
    </div>
    {own ? <WeeklyOffEditor label={`Working days of ${h.name}`} value={own} onChange={(next) => { setOwn(next); setDirty(true); }} /> : null}
    <p className="text-sm text-on-surface-variant">{weeklyOffSummary(own ?? school)}{own ? "" : " (as the whole school)"}.</p>
    {error && <p role="alert" className="text-sm text-error">{error}</p>}
    {dirty && <Button size="sm" disabled={busy} onClick={save}><Save size={14} />{busy ? "Saving…" : `Save ${h.name} working days`}</Button>}
  </li>;
}
