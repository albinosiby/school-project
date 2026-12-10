"use client";
// The graded assignments a class owes in each subject, as planned in Settings → Exams & Assignments
// (plannedAssignments.ts): the slots of a class with their saved marks (useClassAssignments) and the marks sheet of
// one slot (title, date, marks out of the planned maximum). Shown on a class's Subjects tab
// (features/ops/ClassSubjects.tsx). Homework is separate and never counts here.
import { useMemo, useState } from "react";
import { Button, Input, Modal, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AcademicClass } from "@/lib/academicStreams";
import { useSchoolSubjects } from "@/lib/schoolSubjects";
import { useCollection } from "@/lib/useCollection";
import { useYearStructure } from "@/features/settings/academicStructure";
import type { AssessmentPlan } from "./assessmentPlan";
import type { SubjectScheme } from "./assessmentScheme";
import { assignmentMarksError, assignmentSlots, cleanAssignmentMarks, type AssignmentDoc, type AssignmentSlot } from "./plannedAssignments";

/** The planned assignments of one class with their saved marks, and how to save a slot's marks. */
export function useClassAssignments(classId: string) {
  const year = useYearStructure();
  const classes = useCollection<AcademicClass>("classes");
  const plans = useCollection<Partial<AssessmentPlan> & { id: string }>("set_assessment_plans");
  const schemes = useCollection<SubjectScheme>("set_subject_schemes");
  const saved = useCollection<AssignmentDoc>("exm_assignments");
  const catalog = useSchoolSubjects();
  const ready = year.ready && catalog.ready && [classes, plans, schemes, saved].every((c) => c.ready);
  const slots = useMemo(() => (ready ? assignmentSlots({ hierarchies: year.hierarchies, classes: classes.rows, plans: plans.rows, schemes: schemes.rows, catalog: catalog.subjects.filter((s) => s.active).map((s) => s.name) }).filter((s) => s.classId === classId) : []),
    [ready, classId, year.hierarchies, classes.rows, plans.rows, schemes.rows, catalog.subjects]);
  const docs = useMemo(() => new Map(saved.rows.filter((d) => !d.deleted).map((d) => [d.id, d] as const)), [saved.rows]);
  const save = async (slot: AssignmentSlot, data: Omit<AssignmentDoc, "id">) => { if (docs.has(slot.id)) await saved.update(slot.id, data as never); else await saved.create({ id: slot.id, ...data } as never); };
  return { ready, slots, docs, save };
}

export function AssignmentSheet({ slot, doc, roster, onSave, onClose }: { slot: AssignmentSlot; doc?: AssignmentDoc; roster: { id: string; name: string; roll?: string | number }[]; onSave: (data: Omit<AssignmentDoc, "id">) => Promise<void>; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(doc?.title ?? "");
  const [date, setDate] = useState(doc?.date ?? "");
  const [marks, setMarks] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(doc?.marks ?? {}).map(([id, n]) => [id, String(n)])));
  const [busy, setBusy] = useState(false);
  const problem = assignmentMarksError(marks, slot.maxMarks);
  const marked = roster.filter((s) => (marks[s.id] ?? "").trim() !== "").length;
  const save = async () => {
    setBusy(true);
    try {
      await onSave({ classId: slot.classId, grade: slot.grade, subject: slot.subject, periodId: slot.periodId, periodName: slot.periodName, number: slot.number, maxMarks: slot.maxMarks,
        title: title.trim(), date, marks: cleanAssignmentMarks(marks, roster.map((s) => s.id)) });
      toast("Assignment marks saved");
      onClose();
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Could not save the marks", "error"); } finally { setBusy(false); }
  };
  return <Modal open onClose={onClose} title={`Assignment ${slot.number} of ${slot.of} · ${slot.subject}`} subtitle={`${slot.classLabel} · ${slot.periodName} · out of ${slot.maxMarks}`} width="max-w-2xl"
    footer={<><p className="mr-auto text-sm" aria-live="polite">{marked} of {roster.length} marked</p><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={busy || !!problem} onClick={save}>{busy ? "Saving…" : "Save marks"}</Button></>}>
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <label className="text-xs font-semibold text-on-surface-variant">Topic or title<Input aria-label="Assignment title" className="mt-1" maxLength={120} placeholder="e.g. Chapter 3 worksheet" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="text-xs font-semibold text-on-surface-variant">Given on<Input aria-label="Assignment date" type="date" className="mt-1" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {!roster.length && <p className="text-sm text-on-surface-variant">This class has no active students.</p>}
      <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">{roster.map((s) => {
        const raw = marks[s.id] ?? "", n = Number(raw), bad = raw.trim() !== "" && (!Number.isInteger(n) || n < 0 || n > slot.maxMarks);
        return <li key={s.id} className="flex items-center justify-between gap-3 text-sm"><span className="truncate">{s.roll ? `${s.roll}. ` : ""}{s.name}</span>
          <input type="number" inputMode="numeric" min={0} max={slot.maxMarks} step="1" aria-label={`Marks of ${s.name}`} aria-invalid={bad} value={raw} onChange={(e) => setMarks({ ...marks, [s.id]: e.target.value })}
            className={cn("h-9 w-20 rounded border px-2 text-center font-mono text-sm focus:outline-2 focus:outline-secondary/30", bad ? "border-error bg-error-container/40 text-error" : "border-outline-variant bg-surface-container-lowest")} /></li>;
      })}</ul>
      {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
    </div>
  </Modal>;
}
