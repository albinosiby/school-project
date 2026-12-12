"use client";
// Settings → Academic Year: the year's dates, then the academic hierarchies. A hierarchy is how a group of grades runs
// its year: hierarchy (e.g. Secondary classes, Grades 8–10) → its terms or semesters (no dates) → the exams in each.
// It is added in four steps: 1 Grades, 2 Terms or semesters (how many, their names), 3 Exams (internal exams? how
// many? a term exam at the end? others?), 4 Name. See academicStructure.ts for the data.
import { useState } from "react";
import { AlertTriangle, CalendarRange, Check, GraduationCap, Network, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, LoadingSkeleton, useToast } from "@/components/ui";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";
import { compareGrades } from "@/lib/academicStreams";
import {
  cleanPeriodExams, finalExam, gradeList, hierarchyError, hierarchyId, INTERNAL, isFinal, newPeriodId, periodSummary,
  useSchoolGrades, useYearStructure, type AcademicHierarchy, type PeriodLabel, type YearPeriod,
} from "./academicStructure";
import { TermExamsQuestions } from "./TermExamsQuestions";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
const span = (start?: string, end?: string) => `${start ? fmtDate(start) : "—"} – ${end ? fmtDate(end) : "—"}`;
type Col = ReturnType<typeof useYearStructure>["col"];

/** A hierarchy drawn as a tree: name and grades, then each term with its exams. */
function Tree({ h, allGrades, example }: { h: AcademicHierarchy; allGrades: string[]; example?: boolean }) {
  return <div className="text-sm">
    <p className="font-semibold">{h.name || "Unnamed"} <span className="font-normal text-on-surface-variant">· {example ? `Grades ${h.grades.join(", ")}` : gradeList(h.grades, allGrades)}</span></p>
    <ul className="ml-2 mt-2 space-y-1.5 border-l-2 border-outline-variant/60 pl-4">{h.periods.map((p) => <li key={p.id} className="relative">
      <span className="absolute -left-4 top-2.5 h-0.5 w-3 bg-outline-variant/60" />
      <span className="font-medium">{p.name}</span>
      <span className="text-on-surface-variant"> → {periodSummary(p.exams) || "no exams"}</span></li>)}</ul>
  </div>;
}

/** A saved hierarchy at a glance: who follows it, then its terms left to right, each with its dates and exams. */
function HierarchyCard({ h, allGrades, actions }: { h: AcademicHierarchy; allGrades: string[]; actions: React.ReactNode }) {
  const word = h.periodLabel.toLowerCase();
  return <article aria-label={`${h.name} hierarchy`} className="overflow-hidden rounded-xl border border-outline-variant/60">
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-surface-container-low px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{h.name || "Unnamed"}<Badge tone="info">{h.periods.length} {word}{h.periods.length === 1 ? "" : "s"}</Badge></p>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-on-surface-variant"><GraduationCap size={14} />{gradeList(h.grades, allGrades)}</p>
      </div>
      {actions}
    </header>
    <ol aria-label={`${h.name} ${word}s`} className="grid gap-3 p-4 sm:grid-cols-2 lg:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" style={{ "--n": Math.min(4, Math.max(1, h.periods.length)) } as React.CSSProperties}>
      {h.periods.map((p, i) => {
        const dates = h.calendar?.periods[p.id];
        const exams = p.exams.filter((e) => e.count > 0);
        return <li key={p.id} className="rounded-lg border border-outline-variant/50 p-3">
          <p className="flex items-center gap-2 font-semibold"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-info-container text-xs text-secondary">{i + 1}</span>{p.name}</p>
          <p className={cn("mt-1 text-xs", dates?.start ? "text-on-surface-variant" : "text-outline")}>{dates?.start ? span(dates.start, dates.end || dates.start) : "Dates not set"}</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {exams.map((e) => <li key={e.key} className="flex items-center gap-1.5 rounded-full bg-surface-container px-2.5 py-0.5 text-xs font-medium">{e.name}{e.count > 1 && <span className="rounded-full bg-secondary px-1.5 text-[10px] font-bold text-on-secondary">×{e.count}</span>}</li>)}
            {!exams.length && <li className="text-xs text-outline">No exams</li>}
          </ul>
        </li>;
      })}
    </ol>
  </article>;
}

const EXAMPLE: AcademicHierarchy = { id: "example", name: "Secondary classes", periodLabel: "Term", grades: ["8", "9", "10"], periods: [1, 2].map((n) => ({
  id: `e${n}`, name: `Term ${n}`, exams: [{ ...INTERNAL }, finalExam("Term")] })) };

export function AcademicYearSettings({ academicYear, onSaved }: { academicYear: string; onSaved?: (info: { hierarchy: string }) => unknown }) {
  const year = useYearStructure();
  const school = useSchoolGrades();
  const toast = useToast();
  /** the hierarchy being added ("new") or changed (its id) */
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState("");
  if (!year.ready || !school.ready) return <LoadingSkeleton variant="table" label="Loading the academic year…" />;
  if (year.error) return <div role="alert"><p>Could not load the academic hierarchies.</p><Button variant="outline" onClick={year.reload}>Retry</Button></div>;

  const { calendar, hierarchies } = year;
  const dates = calendar?.start && calendar.end ? { start: calendar.start, end: calendar.end } : null;
  const saveCalendar = (patch: Record<string, unknown>) => (calendar ? year.config.update("academic_calendar", patch) : year.config.create({ id: "academic_calendar", ...patch }));
  const taken = new Set(hierarchies.flatMap((h) => h.grades));
  const free = school.grades.filter((g) => !taken.has(g));
  const wizard = { all: hierarchies, allGrades: school.grades, col: year.col, onSaved, onClose: () => setEditing(null) };
  const fresh: AcademicHierarchy = { id: "", name: "", periodLabel: "Term", grades: free,
    periods: [1, 2].map((n) => ({ id: newPeriodId(), name: `Term ${n}`, exams: [{ ...INTERNAL }, finalExam("Term")] })) };
  const remove = async (h: AcademicHierarchy) => {
    setRemoving(h.id);
    try { await year.col.remove(h.id); toast(`${h.name} removed`); }
    catch (cause) { toast("Could not remove: " + errText(cause), "error"); } finally { setRemoving(""); }
  };

  return <div className="space-y-6">
    <YearDates academicYear={academicYear} saved={dates} suggested={null} onSave={(next) => saveCalendar(next)} />

    <section aria-label="Academic hierarchy" className="space-y-4">
      <div><h3 className="flex items-center gap-2 font-semibold"><Network size={16} className="text-secondary" />Academic hierarchy</h3>
        <p className="text-sm text-on-surface-variant">How each group of grades runs its year: its terms or semesters, and the exams in each. Grades that run their year the same way share one hierarchy.</p></div>

      {!hierarchies.length && !editing && <div className="space-y-4 rounded-lg border border-dashed border-outline-variant p-5">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">For example</p>
          <div className="mt-2 rounded-lg bg-surface-container-low p-3"><Tree h={EXAMPLE} allGrades={[]} example /></div>
          <p className="mt-2 text-xs text-on-surface-variant">Another school might give Grades 11 and 12 two semesters with only a semester exam each, or one semester for the whole year.</p></div>
        <Button onClick={() => setEditing("new")}><Plus size={16} />Add academic hierarchy</Button>
      </div>}

      {hierarchies.length > 0 && <p aria-label="Grades and their hierarchy" className={cn("flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm", free.length ? "bg-warning-container/60 text-warning" : "bg-success-container/60 text-success")}>
        {free.length ? <AlertTriangle size={16} /> : <Check size={16} />}
        <b>{school.grades.length - free.length} of {school.grades.length} grades covered.</b>
        {free.length > 0 && <span>Not set: {free.map((g) => `Grade ${g}`).join(", ")}</span>}
      </p>}

      {editing === "new" && <HierarchyWizard initial={fresh} isNew {...wizard} />}
      {hierarchies.map((h) => editing === h.id ? <HierarchyWizard key={h.id} initial={h} {...wizard} />
        : <HierarchyCard key={h.id} h={h} allGrades={school.grades} actions={<>
          <Button size="sm" variant="outline" disabled={!!editing || removing === h.id} aria-label={`Edit ${h.name}`} onClick={() => setEditing(h.id)}><Pencil size={14} />Edit</Button>
          <RemoveButton name={h.name} disabled={!!editing || removing === h.id} onRemove={() => remove(h)} />
        </>} />)}
      {hierarchies.length > 0 && <p className="text-sm text-on-surface-variant">Set the dates of the terms, exams and holidays in the <a href="#calendar" className="font-semibold text-secondary hover:underline">Academic Calendar</a> below.</p>}

      {hierarchies.length > 0 && !editing && free.length > 0
        && <Button variant="outline" onClick={() => setEditing("new")}><Plus size={16} />Add academic hierarchy for {free.map((g) => `Grade ${g}`).join(", ")}</Button>}
    </section>
  </div>;
}

function RemoveButton({ name, disabled, onRemove }: { name: string; disabled: boolean; onRemove: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? <span className="flex gap-1"><Button size="sm" variant="ghost" className="text-error" onClick={onRemove}>Yes, remove {name}</Button>
    <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Keep</Button></span>
    : <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Remove ${name}`} onClick={() => setConfirm(true)}><Trash2 size={14} className="text-error" /></Button>;
}

const STEPS = ["Grades", "Terms or semesters", "Exams", "Name"];
const sameExams = (periods: YearPeriod[]) => periods.every((p) => JSON.stringify(cleanPeriodExams(p.exams)) === JSON.stringify(cleanPeriodExams(periods[0]?.exams ?? [])));

/** Add or change a hierarchy in four steps. */
function HierarchyWizard({ initial, isNew, all, allGrades, col, onSaved, onClose }: {
  initial: AcademicHierarchy; isNew?: boolean; all: AcademicHierarchy[]; allGrades: string[]; col: Col;
  onSaved?: (info: { hierarchy: string }) => unknown; onClose: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState(0);
  const [same, setSame] = useState(sameExams(initial.periods));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const word = draft.periodLabel;
  const lower = word.toLowerCase();
  const edit = (next: AcademicHierarchy) => { setDraft(next); setProblem(""); };
  const elsewhere = (grade: string) => all.find((d) => d.id !== draft.id && d.grades.includes(grade));

  const setWord = (next: PeriodLabel) => edit({ ...draft, periodLabel: next, periods: draft.periods.map((p) => ({
    ...p, name: p.name.replace(new RegExp(`^${word}(?= |$)`), next),
    exams: p.exams.map((e) => (isFinal(e) ? { ...finalExam(next), count: e.count } : e)) })) });
  const setCount = (n: number) => edit({ ...draft, periods: Array.from({ length: n }, (_, i) => draft.periods[i]
    ?? { id: newPeriodId(), name: n === 1 ? word : `${word} ${i + 1}`, exams: (draft.periods[0]?.exams ?? [{ ...INTERNAL }, finalExam(word)]).map((e) => ({ ...e })) })
    .map((p, i) => (n > 1 && p.name === word ? { ...p, name: `${word} ${i + 1}` } : n === 1 && p.name === `${word} 1` ? { ...p, name: word } : p)) });
  const setAllExams = (exams: YearPeriod["exams"]) => edit({ ...draft, periods: draft.periods.map((p) => ({ ...p, exams: exams.map((e) => ({ ...e })) })) });

  const clean = (): AcademicHierarchy => ({ ...draft, name: draft.name.trim(), grades: [...draft.grades].sort(compareGrades),
    periods: draft.periods.map((p) => ({ id: p.id, name: p.name.trim(), exams: cleanPeriodExams(p.exams) })) });
  const checks = ["grades", "terms", "exams", "all"] as const;
  const go = (target: number) => {
    if (target > step) { const p = hierarchyError(clean(), all, checks[target - 1]!); if (p) return setProblem(p); }
    setProblem(""); setStep(target);
  };
  const save = async () => {
    const c = clean();
    const p = hierarchyError(c, all);
    if (p) return setProblem(p);
    let id = c.id;
    if (!id) { id = hierarchyId(c.name); let n = 2; while (all.some((x) => x.id === id)) id = `${hierarchyId(c.name)}_${n++}`; }
    setBusy(true);
    try {
      const doc = { name: c.name, periodLabel: c.periodLabel, grades: c.grades, periods: c.periods };
      await (col.rows.some((x) => x.id === id) ? col.update(id, doc) : col.create({ id, ...doc }));
      await onSaved?.({ hierarchy: c.name });
      toast(`${c.name} saved`);
      onClose();
    } catch (cause) { setProblem("Could not save: " + errText(cause)); setBusy(false); }
  };

  return <fieldset disabled={busy} aria-label={isNew ? "New academic hierarchy" : `Edit ${initial.name}`} className="space-y-5 rounded-lg border-2 border-secondary/50 bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-semibold">{isNew ? "New academic hierarchy" : `Edit ${initial.name}`}</p>
      <ol className="flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((name, i) => <li key={name}><button type="button" aria-current={step === i ? "step" : undefined} onClick={() => go(i)}
          className={cn("flex items-center gap-2 rounded-full border px-3 py-1 text-sm", step === i ? "border-secondary bg-info-container font-semibold text-secondary" : "border-outline-variant text-on-surface-variant")}>
          <span className="grid size-5 place-items-center rounded-full bg-surface text-xs">{step > i ? <Check size={12} /> : i + 1}</span>{name}</button></li>)}
      </ol>
    </div>

    {step === 0 && <div className="space-y-3">
      <p className="text-sm font-medium">Which grades run their year this way?</p>
      <div role="group" aria-label="Grades" className="flex flex-wrap gap-2">{allGrades.map((g) => {
        const other = elsewhere(g);
        return <label key={g} className={cn("flex items-center gap-2 rounded-full border px-3 py-1 text-sm", other ? "border-outline-variant/40 text-outline" : draft.grades.includes(g) ? "border-secondary bg-info-container/40" : "border-outline-variant")}>
          <Checkbox aria-label={`Grade ${g}`} checked={draft.grades.includes(g)} disabled={!!other}
            onChange={(e) => edit({ ...draft, grades: e.target.checked ? [...draft.grades, g] : draft.grades.filter((x) => x !== g) })} />
          Grade {g}{other && <span className="text-xs">(in {other.name})</span>}</label>;
      })}</div>
      {!allGrades.length && <p className="text-sm text-on-surface-variant">Add grades under Classes &amp; Sections first.</p>}
    </div>}

    {step === 1 && <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3"><p className="w-64 text-sm font-medium">Is the year divided into terms or semesters?</p>
        <div role="radiogroup" aria-label="Terms or semesters" className="inline-flex rounded-lg border border-outline-variant p-0.5">
          {(["Term", "Semester"] as const).map((w) => <button key={w} type="button" role="radio" aria-checked={word === w} onClick={() => setWord(w)}
            className={cn("rounded-md px-3 py-1 text-sm", word === w ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container")}>{w}s</button>)}
        </div></div>
      <div className="flex flex-wrap items-center gap-3"><p className="w-64 text-sm font-medium">How many {lower}s in the year?</p>
        <div role="radiogroup" aria-label={`Number of ${lower}s`} className="inline-flex rounded-lg border border-outline-variant p-0.5">
          {[1, 2, 3, 4].map((n) => <button key={n} type="button" role="radio" aria-checked={draft.periods.length === n} onClick={() => setCount(n)}
            className={cn("min-w-10 rounded-md px-3 py-1 text-sm", draft.periods.length === n ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container")}>{n}</button>)}
        </div></div>
      <div className="flex flex-wrap gap-3">{draft.periods.map((p, i) => <Field key={p.id} label={`${word} ${i + 1} name`} className="w-48">
        <Input value={p.name} onChange={(e) => edit({ ...draft, periods: draft.periods.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)) })} /></Field>)}</div>
    </div>}

    {step === 2 && <div className="space-y-3">
      {draft.periods.length > 1 && <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={same} onChange={(e) => { setSame(e.target.checked); if (e.target.checked) setAllExams(draft.periods[0]!.exams); }} />The same exams in every {lower}</label>}
      {same || draft.periods.length === 1
        ? <TermExamsQuestions exams={draft.periods[0]!.exams} word={word} where={draft.periods.length > 1 ? `each ${lower}` : draft.periods[0]!.name || lower} onChange={setAllExams} />
        : draft.periods.map((p) => <TermExamsQuestions key={p.id} exams={p.exams} word={word} where={p.name}
          onChange={(exams) => edit({ ...draft, periods: draft.periods.map((x) => (x.id === p.id ? { ...x, exams } : x)) })} />)}
    </div>}

    {step === 3 && <div className="space-y-3">
      <Field label="Name this hierarchy" className="max-w-sm"><Input value={draft.name} placeholder="e.g. Secondary classes" onChange={(e) => edit({ ...draft, name: e.target.value })} /></Field>
      <div aria-label="Summary" className="rounded-lg bg-surface-container-low p-3"><Tree h={clean()} allGrades={allGrades} /></div>
    </div>}

    {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
    <div className="flex flex-wrap gap-2">
      {step > 0 && <Button size="sm" variant="ghost" onClick={() => { setProblem(""); setStep(step - 1); }}>Back</Button>}
      {step < STEPS.length - 1 ? <Button size="sm" onClick={() => go(step + 1)}>Next: {STEPS[step + 1]}</Button>
        : <Button size="sm" onClick={save}><Save size={14} />Save hierarchy</Button>}
      <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
    </div>
  </fieldset>;
}

/** The academic year's start and end dates. */
function YearDates({ academicYear, saved, suggested, onSave }: {
  academicYear: string; saved: { start: string; end: string } | null; suggested: { start: string; end: string } | null;
  onSave: (next: { start: string; end: string }) => Promise<unknown>;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<{ start: string; end: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!draft) return;
    if (!draft.start || !draft.end) return setProblem("Enter the year's start and end dates");
    if (draft.end <= draft.start) return setProblem("The year must end after it starts");
    setBusy(true);
    try { await onSave(draft); setDraft(null); setProblem(""); toast("Academic year dates saved"); }
    catch (cause) { setProblem("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };
  const { date: today } = useSchoolClock();
  const days = (a: string, c: string) => Math.round((Date.parse(`${c}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  const length = saved ? days(saved.start, saved.end) + 1 : 0;
  const gone = saved && today ? Math.max(0, Math.min(length, days(saved.start, today) + 1)) : 0;
  const percent = length ? Math.round((gone / length) * 100) : 0;
  const state = !saved || !today ? null : today < saved.start ? { tone: "info" as const, text: `Starts in ${days(today, saved.start)} days` }
    : today > saved.end ? { tone: "neutral" as const, text: "Year ended" } : { tone: "success" as const, text: "Running now" };
  return <section aria-label="Academic year dates" className="rounded-xl border border-outline-variant/60 bg-surface-container-low p-4">
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
      <div><p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">Academic year</p><p className="text-2xl font-bold">AY {academicYear || "—"}</p></div>
      {draft ? <>
        <Field label="Starts" className="w-44"><Input type="date" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} /></Field>
        <Field label="Ends" className="w-44"><Input type="date" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></Field>
        <Button size="sm" disabled={busy} onClick={save}><Save size={14} />Save dates</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setDraft(null); setProblem(""); }}>Cancel</Button>
      </> : <>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold"><CalendarRange size={16} className="text-secondary" />
            {saved ? span(saved.start, saved.end) : <span className="font-normal text-on-surface-variant">Dates not set{suggested ? ` (the terms run ${span(suggested.start, suggested.end)})` : ""}</span>}
            {state && <Badge tone={state.tone}>{state.text}</Badge>}</p>
          {saved && <p className="text-sm text-on-surface-variant">{Math.round(length / 7)} weeks in all{state?.text === "Running now" ? ` · ${percent}% of the year done` : ""}</p>}
        </div>
        <Button size="sm" variant="outline" onClick={() => setDraft(saved ?? suggested ?? { start: "", end: "" })}><Pencil size={14} />{saved ? "Edit dates" : "Set dates"}</Button>
      </>}
    </div>
    {saved && !draft && <div role="progressbar" aria-label="Academic year progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-3 h-1.5 overflow-hidden rounded-full bg-outline-variant/40">
      <div className="h-full rounded-full bg-secondary" style={{ width: `${percent}%` }} /></div>}
    {problem && <p role="alert" className="mt-2 text-sm text-error">{problem}</p>}
  </section>;
}
