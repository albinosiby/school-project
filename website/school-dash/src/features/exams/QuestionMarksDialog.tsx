"use client";
// Marks entry, question by question, for a paper that has a qn paper marking scheme: one box per question, grouped by
// section. The theory marks are worked out from them (the best `attempt` answers of each section count).
import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { PaperSection } from "./assessmentPlan";
import { cleanScores, patternScore, scoresError, sectionAnswers, type QuestionScores } from "./questionMarks";

export function QuestionMarksDialog({ student, subject, pattern, saved, readOnly, onSave, onClose }: {
  student: string; subject: string; pattern: PaperSection[]; saved?: QuestionScores | null; readOnly?: boolean;
  /** saves the scores and the theory marks they add up to; resolves false when the save failed */
  onSave: (scores: QuestionScores, theory: number) => Promise<boolean>; onClose: () => void;
}) {
  const [scores, setScores] = useState<QuestionScores>(() => cleanScores(pattern, saved ?? {}));
  const [busy, setBusy] = useState(false);
  const result = patternScore(pattern, scores);
  const problem = scoresError(pattern, scores);
  const set = (key: string, i: number, value: string) => setScores((old) => {
    const section = pattern.find((s) => s.key === key)!;
    const row = sectionAnswers(section, old);
    row[i] = value.trim() === "" || !Number.isFinite(Number(value)) ? null : Number(value);
    return { ...old, [key]: row };
  });
  const save = async () => { setBusy(true); const ok = await onSave(cleanScores(pattern, scores), result.total); setBusy(false); if (ok) onClose(); };

  return <Modal open onClose={onClose} title={`${student} · ${subject}`} subtitle="Question-wise marks" width="max-w-3xl"
    footer={<>
      <p className="mr-auto text-sm" aria-live="polite"><b>{result.total} / {result.max}</b> · {result.attempted} of {result.questions} questions attempted</p>
      <Button variant="ghost" onClick={onClose}>{readOnly ? "Done" : "Cancel"}</Button>
      {!readOnly && <Button disabled={busy || !!problem} onClick={save}>{busy ? "Saving…" : "Save marks"}</Button>}
    </>}>
    <div className="space-y-4">
      <p className="text-sm text-on-surface-variant">Enter what the student scored in each question; leave a question empty if it was not attempted. Where a section asks for fewer answers than it has questions, the best ones count.</p>
      {result.sections.map((s, index) => {
        const section = pattern[index]!;
        return <section key={s.key} aria-label={s.name} className="rounded-lg border border-outline-variant/60">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface-container-low px-3 py-2">
            <p className="font-semibold">{s.name} <span className="font-normal text-on-surface-variant">· {section.questions} question{section.questions === 1 ? "" : "s"} × {section.marks} mark{section.marks === 1 ? "" : "s"}{section.attempt < section.questions ? ` · answer any ${section.attempt}` : ""}</span></p>
            <p className="text-sm"><b>{s.scored}</b> / {s.max}</p>
          </header>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 p-3">
            {s.rows.map((q, i) => {
              const bad = q.score !== null && (q.score < 0 || q.score > section.marks || !Number.isInteger(q.score));
              return <label key={q.n} className="text-xs text-on-surface-variant">Q{q.n}
                <input type="number" inputMode="numeric" min={0} max={section.marks} step="1" disabled={readOnly} aria-label={`Question ${q.n} of ${student}`} aria-invalid={bad}
                  value={q.score ?? ""} onChange={(e) => set(s.key, i, e.target.value)}
                  className={cn("mt-0.5 block h-9 w-full rounded border px-2 text-center font-mono text-sm text-on-surface focus:outline-2 focus:outline-secondary/30 disabled:bg-surface-container",
                    bad ? "border-error bg-error-container/40 text-error" : q.score !== null && !q.counts ? "border-dashed border-outline-variant bg-surface-container-low text-on-surface-variant" : "border-outline-variant bg-surface-container-lowest")} />
                {q.score !== null && !q.counts && !bad && <span className="block text-[10px]">not counted</span>}
              </label>;
            })}
          </div>
        </section>;
      })}
      {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
    </div>
  </Modal>;
}
