"use client";
import { useMemo, useState } from "react";
import { Button, Field, Input, Select, SlideOver, Textarea } from "@/components/ui";
import { LIMITS, TASK_PRIORITIES, designationChoices, draftErrors, type Assignee, type TaskDraft, type TaskPriority } from "./tasks";

/** Create or edit a task (admin / assigner). The picker lists eligibleAssignees() grouped by designation and can be narrowed
 * to one designation (Electrician, Plumber, Cleaner…). */
export function TaskForm({ open, title, initial, assignees, busy, onClose, onSave }: {
  open: boolean; title: string; initial: TaskDraft; assignees: Assignee[]; busy: boolean;
  onClose: () => void; onSave: (draft: TaskDraft, assignee: Assignee) => void;
}) {
  const [d, setD] = useState(initial);
  const [shown, setShown] = useState(false);
  const current = assignees.find((a) => a.id === d.assigneeStaffId);
  const [designation, setDesignation] = useState(current?.designation ?? "");
  const designations = useMemo(() => designationChoices(assignees.map((a) => a.designation)), [assignees]);
  const pick = assignees.filter((a) => !designation || a.designation === designation || a.id === d.assigneeStaffId);
  const groups = designationChoices(pick.map((a) => a.designation)).map((g) => [g, pick.filter((a) => a.designation === g)] as const);
  const errors = draftErrors(d, assignees);
  const show = (k: keyof TaskDraft) => (shown ? errors[k] : undefined);
  const set = <K extends keyof TaskDraft>(k: K, v: TaskDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setShown(true);
    if (Object.keys(errors).length || !current) return;
    onSave(d, current);
  }

  return <SlideOver open={open} onClose={onClose} title={title} subtitle="The assignee is notified in the Edvio Staff app." width="max-w-lg"
    footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="task-form" disabled={busy}>{busy ? "Saving…" : "Save task"}</Button></>}>
    <form id="task-form" className="space-y-4" onSubmit={submit} noValidate>
      <Field label="Task" required error={show("title")}>
        <Input value={d.title} maxLength={LIMITS.title} placeholder="e.g. Fix the leaking tap in the staff room" onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field label="Details" error={show("details")} hint={`${d.details.length}/${LIMITS.details}`}>
        <Textarea rows={4} value={d.details} maxLength={LIMITS.details} onChange={(e) => set("details", e.target.value)} />
      </Field>
      <Field label="Location" error={show("location")}>
        <Input value={d.location} maxLength={LIMITS.location} placeholder="e.g. Block B, 2nd floor washroom" onChange={(e) => set("location", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Due date" required error={show("dueDate")}>
          <Input type="date" value={d.dueDate} onChange={(e) => set("dueDate", e.target.value)} />
        </Field>
        <Field label="Due time" error={show("dueTime")} hint="Optional">
          <Input type="time" value={d.dueTime} onChange={(e) => set("dueTime", e.target.value)} />
        </Field>
      </div>
      <Field label="Priority">
        <Select value={d.priority} onChange={(e) => set("priority", e.target.value as TaskPriority)}>
          {TASK_PRIORITIES.map((p) => <option key={p}>{p}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Designation">
          <Select value={designation} onChange={(e) => setDesignation(e.target.value)} aria-label="Filter staff by designation">
            <option value="">All designations</option>
            {designations.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </Field>
        <Field label="Assign to" required error={show("assigneeStaffId")}>
          <Select value={d.assigneeStaffId} onChange={(e) => set("assigneeStaffId", e.target.value)}>
            <option value="">Choose staff…</option>
            {groups.map(([g, rows]) => <optgroup key={g} label={g}>
              {rows.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.designation}</option>)}
            </optgroup>)}
          </Select>
        </Field>
      </div>
      {!assignees.length && <p className="text-sm text-on-surface-variant">No one can receive tasks yet. Give non-teaching staff an Edvio Staff app login in Staff &amp; HR.</p>}
    </form>
  </SlideOver>;
}
