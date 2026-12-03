"use client";
import { useState } from "react";
import { AlertTriangle, CalendarClock, MapPin, UserRound } from "lucide-react";
import { Badge, Button, Field, Modal, SlideOver, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LIMITS, dueLabel, isActive, priorityTone, stampLabel, statusTone, timeline, type StaffTask } from "./tasks";

const DOT = { brand: "bg-secondary", info: "bg-warning", success: "bg-success", danger: "bg-error" } as const;

/** One task with its timeline. `manage`: edit / cancel (admin, assigners). `mine`: start / mark done (the assignee). */
export function TaskDetail({ task, overdue, manage, mine, busy, onClose, onEdit, onCancel, onStart, onDone }: {
  task: StaffTask | null; overdue: boolean; manage: boolean; mine: boolean; busy: boolean; onClose: () => void;
  onEdit?: () => void; onCancel?: (reason: string) => void; onStart?: () => void; onDone?: (note: string) => void;
}) {
  const [ask, setAsk] = useState<"" | "cancel" | "done">("");
  const [text, setText] = useState("");
  if (!task) return null;
  const active = isActive(task);
  const close = () => { setAsk(""); setText(""); };
  const confirm = () => {
    if (ask === "cancel") { if (!text.trim()) return; onCancel?.(text); }
    else onDone?.(text);
    close();
  };

  const actions = <>
    {manage && active && <Button variant="outline" onClick={() => { setText(""); setAsk("cancel"); }} disabled={busy}>Cancel task</Button>}
    {manage && active && <Button variant="outline" onClick={onEdit} disabled={busy}>Edit</Button>}
    {mine && task.status === "Open" && <Button variant="outline" onClick={onStart} disabled={busy}>Start</Button>}
    {mine && active && <Button onClick={() => { setText(""); setAsk("done"); }} disabled={busy}>Mark done</Button>}
  </>;

  return <>
    <SlideOver open onClose={onClose} title={task.title} subtitle={`${task.assigneeName} · ${task.assigneeDesignation}`} width="max-w-lg"
      footer={(manage || mine) && active ? actions : undefined}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Badge tone={statusTone(task.status)}>{task.status}</Badge>
          <Badge tone={priorityTone(task.priority)}>{task.priority} priority</Badge>
          {overdue && <Badge tone="danger"><AlertTriangle size={12} className="mr-1 inline" aria-hidden />Overdue</Badge>}
        </div>
        <dl className="grid gap-3 text-sm">
          <div className="flex items-start gap-2"><CalendarClock size={16} className="mt-0.5 shrink-0 text-outline" aria-hidden />
            <div><dt className="sr-only">Due</dt><dd className={cn(overdue && "font-semibold text-error")}>Due {dueLabel(task)}</dd></div></div>
          {task.location && <div className="flex items-start gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-outline" aria-hidden />
            <div><dt className="sr-only">Location</dt><dd>{task.location}</dd></div></div>}
          <div className="flex items-start gap-2"><UserRound size={16} className="mt-0.5 shrink-0 text-outline" aria-hidden />
            <div><dt className="sr-only">Assigned</dt><dd>{task.assigneeName} ({task.assigneeDesignation}){task.createdByName ? ` · assigned by ${task.createdByName}` : ""}</dd></div></div>
        </dl>
        {task.details && <p className="whitespace-pre-wrap rounded-lg bg-surface-container-low p-3 text-sm">{task.details}</p>}
        <section>
          <h3 className="t-label-caps mb-3 text-on-surface-variant">Timeline</h3>
          <ol className="relative space-y-4 border-l border-outline-variant pl-5">
            {timeline(task).map((e) => <li key={`${e.label}-${e.at}`} className="relative">
              <span className={cn("absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-surface-container-lowest", DOT[e.tone])} aria-hidden />
              <div className="text-sm font-medium">{e.label}</div>
              <div className="t-caption text-outline">{stampLabel(e.at)}</div>
              {e.note && <p className="mt-1 whitespace-pre-wrap text-sm text-on-surface-variant">“{e.note}”</p>}
            </li>)}
          </ol>
        </section>
      </div>
    </SlideOver>
    <Modal open={!!ask} onClose={close} title={ask === "cancel" ? "Cancel this task?" : "Mark this task done?"}
      subtitle={ask === "cancel" ? "The assignee will no longer see it as pending." : "Add a note for the office if you like."}
      footer={<><Button variant="outline" onClick={close}>Back</Button>
        <Button variant={ask === "cancel" ? "danger" : "primary"} disabled={busy || (ask === "cancel" && !text.trim())} onClick={confirm}>
          {ask === "cancel" ? "Cancel task" : "Mark done"}</Button></>}>
      <Field label={ask === "cancel" ? "Reason" : "Note"} required={ask === "cancel"} hint={ask === "done" ? "Optional" : undefined}>
        <Textarea rows={3} value={text} maxLength={ask === "cancel" ? LIMITS.cancelReason : LIMITS.doneNote} onChange={(e) => setText(e.target.value)} autoFocus />
      </Field>
    </Modal>
  </>;
}
