"use client";
import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Plus } from "lucide-react";
import { Badge, Button, Card, DataTable, EmptyState, SearchBox, Select, Tabs, useToast, type Column } from "@/components/ui";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/cn";
import { useCollection, type CollectionFilter } from "@/lib/useCollection";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { TaskDetail } from "./TaskDetail";
import { TaskForm } from "./TaskForm";
import {
  TASK_TABS, blankDraft, cancelPatch, createDoc, designationChoices, donePatch, draftOf, dueLabel, editPatch, eligibleAssignees,
  filterTasks, isOverdue, newTaskId, priorityTone, schoolMoment, sortTasks, startPatch, statusTone, taskCounts,
  type AssigneeSource, type StaffTask, type TaskTab,
} from "./tasks";

/**
 * The task list with status tabs, filters, search, create / edit / cancel and the detail panel (?id=).
 * `manage`: the admin or an assigner (reads every task, creates and manages them). Otherwise only the signed-in staff
 * member's own tasks are listened to (`assigneeStaffId == myStaffId`, what firestore.rules allow them to list).
 * `myStaffId`: the signed-in staff member, who may start / complete their own tasks.
 */
export function TasksBoard({ manage, myStaffId = "", actorName, header }: {
  manage: boolean; myStaffId?: string; actorName: string;
  header: (actions: React.ReactNode) => React.ReactNode;
}) {
  const toast = useToast();
  const filters = useMemo<CollectionFilter[]>(() => (manage ? [] : [["assigneeStaffId", "==", myStaffId]]), [manage, myStaffId]);
  const tasks = useCollection<StaffTask>("stf_tasks", manage || !!myStaffId, filters);
  const staff = useCollection<AssigneeSource>("staff", manage);
  const assignees = useMemo(() => eligibleAssignees(staff.rows), [staff.rows]);
  const clock = useSchoolClock();
  const at = useMemo(() => schoolMoment(clock.now, clock.timezone), [clock.now, clock.timezone]);

  const params = useSearchParams(); const router = useRouter(); const path = usePathname();
  const selectedId = params.get("id") ?? "";
  const open = (id: string) => router.replace(id ? `${path}?id=${encodeURIComponent(id)}` : path, { scroll: false });

  const [tab, setTab] = useState<TaskTab>("Open");
  const [designation, setDesignation] = useState("");
  const [assignee, setAssignee] = useState("");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<null | { id?: string }>(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => sortTasks(tasks.rows), [tasks.rows]);
  const scoped = useMemo(() => filterTasks(rows, { tab: "All", designation, assignee, q }), [rows, designation, assignee, q]);
  const counts = taskCounts(scoped);
  const view = useMemo(() => filterTasks(scoped, { tab }), [scoped, tab]);
  const overdueCount = rows.filter((t) => isOverdue(t, at)).length;
  const designations = designationChoices(rows.map((t) => t.assigneeDesignation));
  const people = useMemo(() => [...new Map(rows.filter((t) => !designation || t.assigneeDesignation === designation)
    .map((t) => [t.assigneeStaffId, t.assigneeName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows, designation]);
  const selected = rows.find((t) => t.id === selectedId) ?? null;
  const editing = form?.id ? rows.find((t) => t.id === form.id) : undefined;
  // keep the person being edited selectable even if they no longer qualify (left, lost the login)
  const formAssignees = editing && !assignees.some((a) => a.id === editing.assigneeStaffId)
    ? [...assignees, { id: editing.assigneeStaffId, name: editing.assigneeName, designation: editing.assigneeDesignation }] : assignees;

  async function run(work: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try { await work(); toast(ok); return true; }
    catch { toast("Could not save the task. Check your connection and permissions.", "error"); return false; }
    finally { setBusy(false); }
  }
  const nowIso = () => new Date().toISOString();

  const columns: Column<StaffTask>[] = [
    { key: "title", header: "Task", sortValue: (t) => t.title.toLowerCase(), render: (t) => <div className="min-w-48">
      <div className="font-semibold text-on-surface">{t.title}</div>
      {t.location && <div className="t-caption text-outline">{t.location}</div>}
    </div> },
    ...(manage ? [{ key: "assignee", header: "Assigned to", sortValue: (t: StaffTask) => t.assigneeName, render: (t: StaffTask) => <div>
      <div className="text-sm font-medium">{t.assigneeName}</div><div className="t-caption text-outline">{t.assigneeDesignation}</div></div> }] : []),
    { key: "due", header: "Due", sortValue: (t) => `${t.dueDate}T${t.dueTime || "23:59"}`, render: (t) => {
      const late = isOverdue(t, at);
      return <div className={cn("whitespace-nowrap text-sm", late && "font-semibold text-error")}>{dueLabel(t)}
        {late && <div className="t-caption flex items-center gap-1"><AlertTriangle size={12} aria-hidden />Overdue</div>}</div>;
    } },
    { key: "priority", header: "Priority", sortValue: (t) => ["Low", "Normal", "High", "Urgent"].indexOf(t.priority), render: (t) => <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge> },
    { key: "status", header: "Status", sortValue: (t) => t.status, render: (t) => <Badge tone={statusTone(t.status)}>{t.status}</Badge> },
  ];

  const newButton = manage ? <Button onClick={() => setForm({})}><Plus size={16} />Assign task</Button> : null;

  return <div>
    {header(newButton)}
    {overdueCount > 0 && <div className="mb-4 flex items-center gap-2 rounded-lg bg-error-container px-4 py-3 text-sm text-on-error-container" role="status">
      <AlertTriangle size={16} aria-hidden />{overdueCount} task{overdueCount === 1 ? " is" : "s are"} overdue.</div>}
    <Card className="pt-4">
      <Tabs className="mb-3 px-5" items={TASK_TABS.map((id) => ({ id, label: id, count: counts[id] }))} value={tab} onChange={(id) => setTab(id as TaskTab)} />
      <DataTable rows={view} columns={columns} onRowClick={(t) => open(t.id)} pageSize={12}
        resetKey={[tab, designation, assignee, q].join("|")}
        toolbar={<>
          <SearchBox value={q} onChange={setQ} placeholder="Search tasks" />
          {manage && <Select aria-label="Designation" value={designation} onChange={(e) => { setDesignation(e.target.value); setAssignee(""); }}>
            <option value="">All designations</option>{designations.map((d) => <option key={d}>{d}</option>)}
          </Select>}
          {manage && <Select aria-label="Assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">All staff</option>{people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>}
        </>}
        empty={<EmptyState title={tasks.ready || tasks.error ? (manage ? "No tasks here" : "No tasks for you here") : "Loading tasks…"}
          hint={manage ? "Assign a job to the electrician, plumber, housekeeping or any staff member with a Staff app login." : "Tasks the office assigns to you appear here."} />} />
    </Card>

    {form && <TaskForm key={form.id ?? "new"} open title={editing ? "Edit task" : "Assign a task"} busy={busy}
      initial={editing ? draftOf(editing) : blankDraft(at.date)} assignees={formAssignees} onClose={() => setForm(null)}
      onSave={async (d, a) => {
        const done = editing
          ? await run(() => tasks.update(editing.id, editPatch(d, a) as Partial<StaffTask>), editing.assigneeStaffId === a.id ? "Task updated" : `Task reassigned to ${a.name}`)
          : await run(() => tasks.create(createDoc(d, a, { uid: auth.currentUser?.uid ?? "", name: actorName }, nowIso(), newTaskId())), `Task assigned to ${a.name}`);
        if (done) setForm(null);
      }} />}

    <TaskDetail key={selected?.id ?? "none"} task={selected} overdue={!!selected && isOverdue(selected, at)} busy={busy}
      manage={manage} mine={!!myStaffId && selected?.assigneeStaffId === myStaffId}
      onClose={() => open("")}
      onEdit={() => selected && setForm({ id: selected.id })}
      onCancel={(reason) => selected && run(() => tasks.update(selected.id, cancelPatch(nowIso(), reason)), "Task cancelled")}
      onStart={() => selected && run(() => tasks.update(selected.id, startPatch(nowIso())), "Task started")}
      onDone={(note) => selected && run(() => tasks.update(selected.id, donePatch(nowIso(), note)), "Task marked done")} />
  </div>;
}
