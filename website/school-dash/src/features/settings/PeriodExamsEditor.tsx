"use client";
// The exams held in one term or semester (Settings → Academic Year): a list of exam cards (name, code, how many), each
// added or edited through a small form like the old exam setup: Exam name, Code, How many. Quick setups fill the usual
// patterns; exams already used in other terms are offered by name so the same exam keeps one name (and one key) across
// the year.
import { useState } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { examKey, periodExamsError, quickSetups, type PeriodExam, type PeriodLabel } from "./academicStructure";

/** "Internal exam" → "IE": the code a new exam starts with until it is typed. */
export const codeOf = (name: string) => name.trim().split(/\s+/).map((w) => w[0] ?? "").join("").toUpperCase().slice(0, 4);

type Draft = { name: string; short: string; count: number; shortTyped: boolean };
const EMPTY: Draft = { name: "", short: "", count: 1, shortTyped: false };

export function PeriodExamsEditor({ exams, onChange, word, periodName, suggestions = [], title, quick = true, emptyText, addLabel = "Add exam" }: {
  exams: PeriodExam[]; onChange: (exams: PeriodExam[]) => void; word: PeriodLabel; periodName: string;
  /** heading (default "Exams in {term}"); `quick` false hides the quick setups; `emptyText` replaces the empty box */
  title?: string; quick?: boolean; emptyText?: string; addLabel?: string;
  /** exams used in the pattern's other terms */
  suggestions?: PeriodExam[];
}) {
  const where = periodName.trim() || `this ${word.toLowerCase()}`;
  /** the exam being edited: its index, "new", or none */
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const offered = suggestions.filter((s, i) => s.key && suggestions.findIndex((x) => x.key === s.key) === i && !exams.some((e) => examKey(e.name) === s.key));
  const total = exams.reduce((sum, e) => sum + (e.count > 0 ? e.count : 0), 0);

  const commit = (index: number | "new", draft: Draft): string => {
    const exam: PeriodExam = { key: examKey(draft.name), name: draft.name.trim(), short: draft.short.trim().toUpperCase(), count: draft.count };
    const next = index === "new" ? [...exams, exam] : exams.map((e, i) => (i === index ? exam : e));
    const problem = periodExamsError(next, where);
    if (problem) return problem.replace(`${where}: `, "");
    onChange(next);
    setEditing(null);
    return "";
  };

  return <div role="group" aria-label={title ? `${title} (${where})` : `Exams in ${where}`} className="space-y-3 rounded-lg border border-outline-variant/60 bg-surface p-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="text-sm font-semibold">{title ?? `Exams in ${where}`}</p>
      <p className="text-xs text-on-surface-variant">{total ? `${total} exam${total === 1 ? "" : "s"} in this ${word.toLowerCase()}` : "None yet"}</p>
    </div>

    {!exams.length && editing === null && !quick && emptyText && <p className="text-sm text-on-surface-variant">{emptyText}</p>}
    {!exams.length && editing === null && quick && <div className="space-y-2 rounded-md border border-dashed border-outline-variant p-3 text-center">
      <p className="text-sm text-on-surface-variant">No exams in {where} yet. Start from a common setup, or add your own.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {quickSetups(word).map((q) => <Button key={q.id} size="sm" variant="outline" onClick={() => onChange(q.exams.map((e) => ({ ...e })))}>{q.label}</Button>)}
      </div>
    </div>}

    {exams.length > 0 && <ol className="space-y-2">{exams.map((exam, i) => editing === i
      ? <li key={i}><ExamForm initial={{ name: exam.name, short: exam.short, count: exam.count, shortTyped: true }} where={where} isNew={false}
        onSave={(draft) => commit(i, draft)} onCancel={() => setEditing(null)} /></li>
      : <li key={i} aria-label={`${exam.name} in ${where}`} className="flex items-center gap-3 rounded-md bg-surface-container-low px-3 py-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-semibold text-on-surface-variant">{i + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{exam.name}<span className="ml-2 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-outline">{exam.short}</span></p>
          <p className="text-xs text-on-surface-variant">{exam.count === 1 ? `Once in ${where}` : `${exam.count} times in ${where}`}</p>
        </div>
        <Button size="sm" variant="ghost" aria-label={`Edit ${exam.name}`} disabled={editing !== null} onClick={() => setEditing(i)}><Pencil size={14} /></Button>
        <Button size="sm" variant="ghost" aria-label={`Remove ${exam.name}`} disabled={editing !== null} onClick={() => onChange(exams.filter((_, j) => j !== i))}><Trash2 size={14} className="text-error" /></Button>
      </li>)}</ol>}

    {editing === "new" && <ExamForm initial={EMPTY} where={where} isNew onSave={(draft) => commit("new", draft)} onCancel={() => setEditing(null)} />}

    {editing === null && <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => setEditing("new")}><Plus size={14} />{addLabel}</Button>
      {offered.length > 0 && <span className="text-xs text-on-surface-variant">Used in other {word.toLowerCase()}s:</span>}
      {offered.map((s) => <Button key={s.key} size="sm" variant="ghost" aria-label={`Add ${s.name}`} onClick={() => onChange([...exams, { ...s, count: s.count || 1 }])}><Plus size={14} />{s.name}</Button>)}
    </div>}
  </div>;
}

/** Add or edit one exam: its name, code and how many times it is held in the term. */
function ExamForm({ initial, where, isNew, onSave, onCancel }: {
  initial: Draft; where: string; isNew: boolean; onSave: (draft: Draft) => string; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState("");
  const set = (patch: Partial<Draft>) => { setDraft((d) => ({ ...d, ...patch })); setProblem(""); };
  const save = () => {
    if (!draft.name.trim()) return setProblem("Enter the exam's name");
    if (!draft.short.trim()) return setProblem("Enter a short code, e.g. INT");
    if (!(Number.isInteger(draft.count) && draft.count >= 1 && draft.count <= 20)) return setProblem("How many times: a whole number from 1 to 20");
    setProblem(onSave(draft));
  };
  return <div role="group" aria-label={isNew ? `New exam in ${where}` : `Edit ${initial.name}`} className="space-y-3 rounded-md border border-secondary/40 bg-info-container/30 p-3">
    <div className="grid gap-3 sm:grid-cols-[1fr_8rem_9rem]">
      <Field label="Exam name"><Input autoFocus value={draft.name} placeholder="Internal exam"
        onChange={(e) => set({ name: e.target.value, ...(draft.shortTyped ? {} : { short: codeOf(e.target.value) }) })} /></Field>
      <Field label="Code"><Input value={draft.short} placeholder="INT" maxLength={8} className="font-mono"
        onChange={(e) => set({ short: e.target.value.toUpperCase(), shortTyped: true })} /></Field>
      <Field label="How many times"><Input type="number" min={1} max={20} value={draft.count}
        onChange={(e) => set({ count: e.target.value === "" ? 0 : Number(e.target.value) })} /></Field>
    </div>
    {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={save}><Check size={14} />{isNew ? "Add exam" : "Save exam"}</Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
    </div>
  </div>;
}
