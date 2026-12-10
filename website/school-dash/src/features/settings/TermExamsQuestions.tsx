"use client";
// The exams of a term (or of every term), asked as questions: are there internal exams, and how many? Is there a
// term exam at the end? Any other exams (added by name, code and how many)? Used by the academic hierarchy steps.
import { cn } from "@/lib/cn";
import { finalExam, INTERNAL, isFinal, periodSummary, type PeriodExam, type PeriodLabel } from "./academicStructure";
import { PeriodExamsEditor } from "./PeriodExamsEditor";

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-outline-variant p-0.5">
    {options.map((o) => <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
      className={cn("min-w-10 rounded-md px-3 py-1 text-sm", value === o.value ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container")}>{o.label}</button>)}
  </div>;
}

export function TermExamsQuestions({ exams, onChange, word, where }: { exams: PeriodExam[]; onChange: (exams: PeriodExam[]) => void; word: PeriodLabel; where: string }) {
  const lower = word.toLowerCase();
  const internal = exams.find((e) => e.key === INTERNAL.key);
  const final = exams.find(isFinal);
  const others = exams.filter((e) => e.key !== INTERNAL.key && !isFinal(e));
  const build = (next: { internals?: number; final?: boolean; others?: PeriodExam[] }) => {
    const n = next.internals ?? internal?.count ?? 0;
    const f = next.final ?? !!final;
    onChange([
      ...(n > 0 ? [{ ...(internal ?? INTERNAL), count: n }] : []),
      ...(next.others ?? others),
      ...(f ? [final ?? finalExam(word)] : []),
    ]);
  };
  return <div role="group" aria-label={`Exams in ${where}`} className="space-y-4 rounded-lg border border-outline-variant/60 bg-surface p-4">
    <div className="flex flex-wrap items-center gap-3">
      <p className="w-72 text-sm">Are there internal exams in {where}?</p>
      <Choice label="Internal exams" value={internal ? "yes" : "no"} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]}
        onChange={(v) => build({ internals: v === "yes" ? internal?.count || INTERNAL.count : 0 })} />
      {internal && <><span className="text-sm text-on-surface-variant">How many?</span>
        <Choice label="How many internal exams" value={internal.count} options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} onChange={(n) => build({ internals: n })} /></>}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <p className="w-72 text-sm">Is there a {lower} exam at the end?</p>
      <Choice label={`${word} exam`} value={final ? "yes" : "no"} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} onChange={(v) => build({ final: v === "yes" })} />
    </div>
    <PeriodExamsEditor exams={others} word={word} periodName={where} onChange={(next) => build({ others: next })} quick={false}
      title="Any other exams?" emptyText="None. Add one if there are, e.g. a model exam." addLabel="Add another exam" />
    <p className="text-sm"><span className="text-on-surface-variant">In {where}:</span> <b>{periodSummary(exams) || "no exams yet"}</b></p>
  </div>;
}
