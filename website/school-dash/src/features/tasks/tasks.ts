// Staff tasks (docs/DATA_CONTRACT.md §18): schools/{sid}/stf_tasks/{tsk_{ms}_{rand}}. Pure helpers shared by the admin
// Tasks page, the staff portal (/me/tasks) and the staff profile card. firestore.rules (staffTask*) enforce the same shape.
import options from "../../../../functions/staffProfileOptions.json";

export const TASK_STATUSES = ["Open", "In progress", "Done", "Cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export type StaffTask = {
  id: string; title: string; details: string; location: string; priority: TaskPriority;
  dueDate: string; dueTime?: string;
  assigneeStaffId: string; assigneeName: string; assigneeDesignation: string;
  status: TaskStatus;
  createdAt: string; createdBy: string; createdByName: string;
  startedAt?: string; doneAt?: string; doneNote?: string; cancelledAt?: string; cancelReason?: string;
  updatedAt?: string; updatedBy?: string;
};

export const LIMITS = { title: 120, details: 1000, location: 120, doneNote: 500, cancelReason: 500 } as const;

/** principal, vice principal and office administrator assign tasks from the staff portal; admins from the dashboard */
export const TASK_ASSIGNER_ROLES = ["principal", "vice_principal", "office_administrator"];
export const canAssignTasks = (user: { role: string; staffRole?: string } | null | undefined) =>
  !!user && (user.role === "admin" || user.role === "owner" || (user.role === "staff" && TASK_ASSIGNER_ROLES.includes(user.staffRole ?? "")));

/** Staff app logins (users.role staff / attendant): every provisioned non-teaching role except driver. */
const STAFF_APP_ROLES = new Set(["principal", "vice_principal", "accountant", "office_administrator", "office_staff", "helper", "general_staff"]);
const GONE = new Set(["Resigned", "Terminated", "Retired", "Suspended"]);
const TEACHING = new Set(options.teachingDesignations.filter((d) => d !== "Other"));
export const NON_TEACHING_DESIGNATIONS: readonly string[] = options.nonTeachingDesignations;

export type AssigneeSource = { id: string; name: string; authUid?: string; staffRole?: string; designation?: string; role?: string; status?: string; category?: string };
export type Assignee = { id: string; name: string; designation: string };

export const designationOf = (s: AssigneeSource) => (s.designation || s.role || "").trim() || "Staff";

/** Active non-teaching staff who can open the Edvio Staff app (a login with a staff / attendant role); no teachers or drivers. */
export function eligibleAssignees(staff: readonly AssigneeSource[]): Assignee[] {
  return staff
    .filter((s) => !!s.authUid && STAFF_APP_ROLES.has(s.staffRole ?? "") && !GONE.has(s.status ?? "")
      && s.category !== "Teaching" && !TEACHING.has(s.designation ?? "") && s.designation !== "Driver")
    .map((s) => ({ id: s.id, name: s.name, designation: designationOf(s) }))
    .sort((a, b) => a.designation.localeCompare(b.designation) || a.name.localeCompare(b.name));
}

/** designations for the filter: the catalogue order first (Electrician, Plumber, Cleaner…), then any others in use */
export function designationChoices(used: Iterable<string>): string[] {
  const seen = new Set([...used].filter(Boolean));
  const known = NON_TEACHING_DESIGNATIONS.filter((d) => seen.has(d));
  return [...known, ...[...seen].filter((d) => !NON_TEACHING_DESIGNATIONS.includes(d)).sort()];
}

/** school-local date and HH:mm (overdue is judged against the school's clock) */
export function schoolMoment(now: number, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export const isActive = (t: Pick<StaffTask, "status">) => t.status === "Open" || t.status === "In progress";
/** an Open / In progress task past its due date (and time, when set; otherwise the end of that day) */
export function isOverdue(t: Pick<StaffTask, "status" | "dueDate" | "dueTime">, at: { date: string; time: string }) {
  if (!isActive(t) || !t.dueDate) return false;
  return t.dueDate < at.date || (t.dueDate === at.date && !!t.dueTime && t.dueTime < at.time);
}

export const dueKey = (t: Pick<StaffTask, "dueDate" | "dueTime">) => `${t.dueDate || "9999-12-31"}T${t.dueTime || "23:59"}`;
/** active first by due (soonest first), then finished ones, latest first */
export function sortTasks<T extends StaffTask>(rows: readonly T[]): T[] {
  const finished = (t: StaffTask) => t.doneAt || t.cancelledAt || t.updatedAt || t.createdAt || "";
  return [...rows].sort((a, b) => {
    const aa = isActive(a), bb = isActive(b);
    if (aa !== bb) return aa ? -1 : 1;
    if (aa) return dueKey(a).localeCompare(dueKey(b)) || TASK_PRIORITIES.indexOf(b.priority) - TASK_PRIORITIES.indexOf(a.priority);
    return finished(b).localeCompare(finished(a));
  });
}

export type TaskTab = TaskStatus | "All";
export const TASK_TABS: TaskTab[] = ["Open", "In progress", "Done", "Cancelled", "All"];
export function taskCounts(rows: readonly StaffTask[]): Record<TaskTab, number> {
  const c: Record<TaskTab, number> = { Open: 0, "In progress": 0, Done: 0, Cancelled: 0, All: rows.length };
  for (const t of rows) if (t.status in c) c[t.status]++;
  return c;
}

export function filterTasks<T extends StaffTask>(rows: readonly T[], f: { tab: TaskTab; designation?: string; assignee?: string; q?: string }): T[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return rows.filter((t) => (f.tab === "All" || t.status === f.tab)
    && (!f.designation || t.assigneeDesignation === f.designation)
    && (!f.assignee || t.assigneeStaffId === f.assignee)
    && (!q || [t.title, t.details, t.location, t.assigneeName, t.assigneeDesignation, t.createdByName].join(" ").toLowerCase().includes(q)));
}

export const newTaskId = (now = Date.now(), rand = Math.random()) => `tsk_${now}_${rand.toString(36).slice(2, 8) || "0"}`;

export type TaskDraft = { title: string; details: string; location: string; priority: TaskPriority; dueDate: string; dueTime: string; assigneeStaffId: string };
export const blankDraft = (dueDate: string): TaskDraft => ({ title: "", details: "", location: "", priority: "Normal", dueDate, dueTime: "", assigneeStaffId: "" });
export const draftOf = (t: StaffTask): TaskDraft => ({ title: t.title, details: t.details ?? "", location: t.location ?? "", priority: t.priority, dueDate: t.dueDate, dueTime: t.dueTime ?? "", assigneeStaffId: t.assigneeStaffId });

/** field → message, empty when the draft can be saved */
export function draftErrors(d: TaskDraft, assignees: readonly Assignee[]): Partial<Record<keyof TaskDraft, string>> {
  const e: Partial<Record<keyof TaskDraft, string>> = {};
  if (!d.title.trim()) e.title = "Enter what needs to be done.";
  else if (d.title.trim().length > LIMITS.title) e.title = `At most ${LIMITS.title} characters.`;
  if (d.details.trim().length > LIMITS.details) e.details = `At most ${LIMITS.details} characters.`;
  if (d.location.trim().length > LIMITS.location) e.location = `At most ${LIMITS.location} characters.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dueDate)) e.dueDate = "Choose a due date.";
  if (d.dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.dueTime)) e.dueTime = "Use HH:mm.";
  if (!assignees.some((a) => a.id === d.assigneeStaffId)) e.assigneeStaffId = "Choose who should do it.";
  return e;
}

/** the task's content fields from a draft (dueTime is omitted when empty, never stored as "") */
function contentOf(d: TaskDraft, a: Assignee) {
  return {
    title: d.title.trim(), details: d.details.trim(), location: d.location.trim(), priority: d.priority, dueDate: d.dueDate,
    ...(d.dueTime ? { dueTime: d.dueTime } : {}),
    assigneeStaffId: a.id, assigneeName: a.name, assigneeDesignation: a.designation,
  };
}

export function createDoc(d: TaskDraft, a: Assignee, by: { uid: string; name: string }, nowIso: string, id: string) {
  return { id, ...contentOf(d, a), status: "Open" as const, createdAt: nowIso, createdBy: by.uid, createdByName: by.name, updatedAt: nowIso, updatedBy: by.uid };
}
/** edit / reassign: content only (a cleared time becomes "", which the rules accept as no time) */
export const editPatch = (d: TaskDraft, a: Assignee) => ({ dueTime: "", ...contentOf(d, a) });
export const startPatch = (nowIso: string) => ({ status: "In progress" as const, startedAt: nowIso });
export function donePatch(nowIso: string, note: string) {
  const n = note.trim();
  return { status: "Done" as const, doneAt: nowIso, ...(n ? { doneNote: n.slice(0, LIMITS.doneNote) } : {}) };
}
export const cancelPatch = (nowIso: string, reason: string) => ({ status: "Cancelled" as const, cancelledAt: nowIso, cancelReason: reason.trim().slice(0, LIMITS.cancelReason) });

export type TimelineEntry = { at: string; label: string; note?: string; tone: "brand" | "info" | "success" | "danger" };
export function timeline(t: StaffTask): TimelineEntry[] {
  const rows: TimelineEntry[] = [{ at: t.createdAt, label: `Assigned to ${t.assigneeName}${t.createdByName ? ` by ${t.createdByName}` : ""}`, tone: "brand" }];
  if (t.startedAt) rows.push({ at: t.startedAt, label: "Started", tone: "info" });
  if (t.doneAt) rows.push({ at: t.doneAt, label: `Marked done by ${t.assigneeName}`, note: t.doneNote, tone: "success" });
  if (t.cancelledAt) rows.push({ at: t.cancelledAt, label: "Cancelled", note: t.cancelReason, tone: "danger" });
  return rows.filter((r) => !!r.at).sort((a, b) => a.at.localeCompare(b.at));
}

export const priorityTone = (p: TaskPriority) => (p === "Urgent" ? "danger" : p === "High" ? "warning" : p === "Low" ? "neutral" : "info") as "danger" | "warning" | "neutral" | "info";
export const statusTone = (s: TaskStatus) => (s === "Done" ? "success" : s === "Cancelled" ? "neutral" : s === "In progress" ? "info" : "brand") as "success" | "neutral" | "info" | "brand";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "5 Dec 2026, 4:30 PM" / "5 Dec 2026" */
export function dueLabel(t: Pick<StaffTask, "dueDate" | "dueTime">) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t.dueDate ?? "");
  if (!m) return t.dueDate || "—";
  const day = `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}`;
  if (!t.dueTime) return day;
  const [h, min] = t.dueTime.split(":").map(Number);
  return `${day}, ${(h! % 12) || 12}:${String(min).padStart(2, "0")} ${h! >= 12 ? "PM" : "AM"}`;
}
/** ISO timestamp → "5 Dec 2026, 4:30 PM" in the viewer's zone */
export const stampLabel = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
