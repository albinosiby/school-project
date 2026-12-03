// Staff tasks (DATA_CONTRACT 18): the office assigns a job (electrician, plumber, cleaner…) in schools/{sid}/stf_tasks/{id}.
//   assign / reassign → the assignee hears about it in the Edvio Staff app (push + stf_notifications row, appMessaging.direct)
//   Done              → the admin bell (schools/{sid}/notifications, notifyAdmin in index.js)
// Pure builders below (unit tested in staffTasks.test.js); the factory wires the trigger like transport.js.
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions/v2");
const { dayLabel, t12 } = require("./crewNotices");

const ACTIVE = new Set(["Open", "In progress"]);
const STAFF_APP_ROLES = new Set(["staff", "attendant"]);
const text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const clip = (v, n) => { const s = text(v); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/** "5 Dec 4:30 PM", "5 Dec", or the raw value when it is not a date */
function dueLabel(task) {
  const day = dayLabel(task?.dueDate) || text(task?.dueDate);
  const time = /^\d{2}:\d{2}$/.test(text(task?.dueTime)) ? t12(task.dueTime) : "";
  return [day, time].filter(Boolean).join(" ");
}

/** The person who must hear about the task now: a new active task, or an active task moved to someone else. */
function needsAssignNotice(before, after) {
  if (!after || !ACTIVE.has(after.status) || !text(after.assigneeStaffId)) return false;
  return !before || text(before.assigneeStaffId) !== text(after.assigneeStaffId);
}

/** Staff app message for the assignee (null when nothing to send). */
function assignNotice(before, after, id) {
  if (!needsAssignNotice(before, after)) return null;
  const due = dueLabel(after);
  return {
    type: "general",
    title: `New task: ${clip(after.title, 100) || "Task"}`,
    body: [clip(after.location, 120), due ? `due ${due}` : "", text(after.priority)].filter(Boolean).join(" · "),
    route: `/tasks/${id}`,
  };
}

/** Dedupe key for appMessaging.direct: one message per (task, assignee, write) so a retried trigger never notifies twice
 * while a later reassignment back to the same person still does. */
const assignSource = (id, after) => `task:${id}:${text(after?.assigneeStaffId)}:${text(after?.updatedAt) || text(after?.createdAt)}`;

/** Admin bell row when the task moves to Done (null otherwise). */
function doneAdminNotice(before, after, id) {
  if (!after || after.status !== "Done" || before?.status === "Done") return null;
  const who = text(after.assigneeName) || "Staff";
  const note = clip(after.doneNote, 160);
  return {
    category: "ops",
    title: `Task done: ${clip(after.title, 100) || "Task"}`,
    body: [`by ${who}`, clip(after.location, 120), note ? `“${note}”` : ""].filter(Boolean).join(" · "),
    href: `/tasks?id=${encodeURIComponent(id)}`,
  };
}

/** Staff app logins of a staff record (users.role staff or attendant). */
const staffAppUsers = (docs) => docs.filter((u) => STAFF_APP_ROLES.has(u.get("role")));

function factory({ db, notifyAdmin }) {
  const onStaffTaskWritten = onDocumentWritten("schools/{sid}/stf_tasks/{id}", async (e) => {
    const { sid, id } = e.params;
    const before = e.data?.before?.data() ?? null, after = e.data?.after?.data() ?? null;
    const notice = assignNotice(before, after, id);
    if (notice) {
      const users = await db.collection("users").where("schoolId", "==", sid).where("staffId", "==", text(after.assigneeStaffId)).get();
      const logins = staffAppUsers(users.docs);
      const { appMessaging } = require("./appMessaging");
      for (const u of logins) await appMessaging().direct(sid, u.id, assignSource(id, after), notice);
      if (!logins.length) logger.info("task assignee has no Staff app login", { sid, id });
    }
    const done = doneAdminNotice(before, after, id);
    if (done) await notifyAdmin(sid, done);
  });
  return { onStaffTaskWritten };
}

module.exports = Object.assign(factory, { dueLabel, needsAssignNotice, assignNotice, assignSource, doneAdminNotice, staffAppUsers });
