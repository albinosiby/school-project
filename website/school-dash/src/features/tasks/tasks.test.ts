import { describe, expect, it } from "vitest";
import {
  canAssignTasks, cancelPatch, createDoc, designationChoices, donePatch, draftErrors, dueLabel, editPatch, eligibleAssignees,
  filterTasks, isOverdue, newTaskId, schoolMoment, sortTasks, startPatch, taskCounts, timeline, blankDraft, type StaffTask,
} from "./tasks";

const AT = "2026-12-03T09:00:00.000Z";
const task = (over: Partial<StaffTask> = {}): StaffTask => ({
  id: "tsk_1_a", title: "Fix the tap", details: "", location: "Staff room", priority: "Normal", dueDate: "2026-12-05",
  assigneeStaffId: "stf_e1", assigneeName: "Ravi", assigneeDesignation: "Plumber", status: "Open",
  createdAt: AT, createdBy: "a1", createdByName: "Office", ...over,
});

describe("who assigns and who can be assigned", () => {
  it("admins and the principal / vice principal / office administrator assign", () => {
    expect(canAssignTasks({ role: "admin" })).toBe(true);
    expect(canAssignTasks({ role: "staff", staffRole: "principal" })).toBe(true);
    expect(canAssignTasks({ role: "staff", staffRole: "office_administrator" })).toBe(true);
    expect(canAssignTasks({ role: "staff", staffRole: "accountant" })).toBe(false);
    expect(canAssignTasks({ role: "teacher", staffRole: "principal" })).toBe(false);
    expect(canAssignTasks(null)).toBe(false);
  });

  it("assignees: active non-teaching staff with a Staff app login, no teachers or drivers", () => {
    const staff = [
      { id: "e1", name: "Ravi", authUid: "u1", staffRole: "general_staff", designation: "Plumber", status: "Active" },
      { id: "e2", name: "Anil", authUid: "u2", staffRole: "general_staff", designation: "Electrician" },
      { id: "e3", name: "Sunita", authUid: "u3", staffRole: "helper", designation: "Bus Attendant" },
      { id: "e4", name: "No login", staffRole: "general_staff", designation: "Cleaner" },
      { id: "t1", name: "Teacher", authUid: "u5", staffRole: "teacher", designation: "Teacher" },
      { id: "d1", name: "Driver", authUid: "u6", staffRole: "driver", designation: "Driver" },
      { id: "x1", name: "Gone", authUid: "u7", staffRole: "general_staff", designation: "Cleaner", status: "Resigned" },
      { id: "l1", name: "Legacy teacher", authUid: "u8" },
      { id: "o1", name: "Meera", authUid: "u9", staffRole: "office_staff", role: "Office Staff" },
    ];
    expect(eligibleAssignees(staff)).toEqual([
      { id: "e3", name: "Sunita", designation: "Bus Attendant" },
      { id: "e2", name: "Anil", designation: "Electrician" },
      { id: "o1", name: "Meera", designation: "Office Staff" },
      { id: "e1", name: "Ravi", designation: "Plumber" },
    ]);
  });

  it("designation filter follows the catalogue, then other values", () => {
    expect(designationChoices(["Plumber", "Zookeeper", "Electrician", ""])).toEqual(["Electrician", "Plumber", "Zookeeper"]);
  });
});

describe("listing", () => {
  const at = { date: "2026-12-05", time: "12:00" };
  it("overdue: active tasks past their due date, or due time today", () => {
    expect(isOverdue(task({ dueDate: "2026-12-04" }), at)).toBe(true);
    expect(isOverdue(task({ dueDate: "2026-12-05" }), at)).toBe(false);
    expect(isOverdue(task({ dueDate: "2026-12-05", dueTime: "11:30" }), at)).toBe(true);
    expect(isOverdue(task({ dueDate: "2026-12-05", dueTime: "12:30" }), at)).toBe(false);
    expect(isOverdue(task({ dueDate: "2026-12-01", status: "Done" }), at)).toBe(false);
    expect(isOverdue(task({ dueDate: "2026-12-01", status: "In progress" }), at)).toBe(true);
  });

  it("school moment uses the school's time zone", () => {
    expect(schoolMoment(Date.parse("2026-12-03T20:00:00Z"), "Asia/Kolkata")).toEqual({ date: "2026-12-04", time: "01:30" });
  });

  it("counts, filters and sorts", () => {
    const rows = [
      task({ id: "a", dueDate: "2026-12-07" }),
      task({ id: "b", dueDate: "2026-12-06", status: "In progress", assigneeDesignation: "Electrician", assigneeStaffId: "stf_e2", assigneeName: "Anil" }),
      task({ id: "c", status: "Done", doneAt: "2026-12-02T00:00:00.000Z" }),
      task({ id: "d", status: "Done", doneAt: "2026-12-03T00:00:00.000Z" }),
      task({ id: "e", status: "Cancelled", cancelledAt: AT, title: "Paint the gate" }),
      task({ id: "f", dueDate: "2026-12-06", dueTime: "09:00", priority: "Urgent" }),
    ];
    expect(taskCounts(rows)).toEqual({ Open: 2, "In progress": 1, Done: 2, Cancelled: 1, All: 6 });
    expect(sortTasks(rows).map((t) => t.id)).toEqual(["f", "b", "a", "e", "d", "c"]);
    expect(filterTasks(rows, { tab: "All", designation: "Electrician" }).map((t) => t.id)).toEqual(["b"]);
    expect(filterTasks(rows, { tab: "Open", assignee: "stf_e1" }).map((t) => t.id)).toEqual(["a", "f"]);
    expect(filterTasks(rows, { tab: "All", q: "gate" }).map((t) => t.id)).toEqual(["e"]);
    expect(filterTasks(rows, { tab: "All", q: "anil" }).map((t) => t.id)).toEqual(["b"]);
  });
});

describe("writes", () => {
  const a = { id: "stf_e1", name: "Ravi", designation: "Plumber" };
  it("ids are tsk_{ms}_{rand}", () => {
    expect(newTaskId(1764751200000, 0.123456)).toMatch(/^tsk_1764751200000_[a-z0-9]+$/);
  });

  it("validates the draft", () => {
    const d = blankDraft("2026-12-05");
    expect(Object.keys(draftErrors(d, [a])).sort()).toEqual(["assigneeStaffId", "title"]);
    expect(draftErrors({ ...d, title: "Fix", assigneeStaffId: "stf_e1" }, [a])).toEqual({});
    expect(draftErrors({ ...d, title: "x".repeat(121), assigneeStaffId: "stf_e1", dueTime: "25:00" }, [a])).toEqual({ title: "At most 120 characters.", dueTime: "Use HH:mm." });
  });

  it("create, edit, start, done and cancel write the contract fields", () => {
    const d = { ...blankDraft("2026-12-05"), title: " Fix the tap ", location: "Staff room", assigneeStaffId: "stf_e1" };
    expect(createDoc(d, a, { uid: "pr", name: "Principal" }, AT, "tsk_1_a")).toEqual({
      id: "tsk_1_a", title: "Fix the tap", details: "", location: "Staff room", priority: "Normal", dueDate: "2026-12-05",
      assigneeStaffId: "stf_e1", assigneeName: "Ravi", assigneeDesignation: "Plumber",
      status: "Open", createdAt: AT, createdBy: "pr", createdByName: "Principal", updatedAt: AT, updatedBy: "pr",
    });
    expect(editPatch({ ...d, dueTime: "16:30" }, a)).toMatchObject({ dueTime: "16:30", title: "Fix the tap" });
    expect(editPatch(d, a).dueTime).toBe("");
    expect(startPatch(AT)).toEqual({ status: "In progress", startedAt: AT });
    expect(donePatch(AT, "  ")).toEqual({ status: "Done", doneAt: AT });
    expect(donePatch(AT, " Washer replaced ")).toEqual({ status: "Done", doneAt: AT, doneNote: "Washer replaced" });
    expect(cancelPatch(AT, " Vendor did it ")).toEqual({ status: "Cancelled", cancelledAt: AT, cancelReason: "Vendor did it" });
  });

  it("timeline and due label", () => {
    const t = task({ status: "Done", startedAt: "2026-12-04T09:00:00.000Z", doneAt: "2026-12-04T10:00:00.000Z", doneNote: "OK" });
    expect(timeline(t).map((e) => e.label)).toEqual(["Assigned to Ravi by Office", "Started", "Marked done by Ravi"]);
    expect(timeline(t)[2]!.note).toBe("OK");
    expect(dueLabel({ dueDate: "2026-12-05", dueTime: "16:30" })).toBe("5 Dec 2026, 4:30 PM");
    expect(dueLabel({ dueDate: "2026-12-05", dueTime: "" })).toBe("5 Dec 2026");
  });
});
