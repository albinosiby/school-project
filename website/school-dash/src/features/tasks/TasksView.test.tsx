import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TasksView } from "./TasksView";
import { PortalTasksView } from "./PortalTasksView";
import { visibleLinks } from "@/components/portal/nav";
import { authState, dialog, field, getRow, renderUI, screen, seed, setUrl, within, writesTo } from "@/test/render";

const NOW = new Date("2026-12-05T06:30:00.000Z"); // 12:00 in Asia/Kolkata
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); setUrl("/tasks"); });
afterEach(() => { vi.useRealTimers(); });

const AT = "2026-12-03T09:00:00.000Z";
const staff = [
  { id: "stf_e1", name: "Ravi Kumar", authUid: "u1", staffRole: "general_staff", designation: "Plumber", status: "Active" },
  { id: "stf_e2", name: "Anil Das", authUid: "u2", staffRole: "general_staff", designation: "Electrician", status: "Active" },
  { id: "stf_t1", name: "Mrs. Teacher", authUid: "u3", staffRole: "teacher", designation: "Teacher", status: "Active" },
  { id: "stf_d1", name: "Mr. Driver", authUid: "u4", staffRole: "driver", designation: "Driver", status: "Active" },
];
const task = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: "Fix the tap", details: "", location: "Staff room", priority: "Normal", dueDate: "2026-12-06",
  assigneeStaffId: "stf_e1", assigneeName: "Ravi Kumar", assigneeDesignation: "Plumber", status: "Open",
  createdAt: AT, createdBy: "admin_uid", createdByName: "Office", ...over,
});

describe("admin Tasks page", () => {
  it("counts tasks per status, flags overdue ones and filters by designation", async () => {
    seed({ staff, stf_tasks: [
      task("tsk_1_a", { dueDate: "2026-12-04", title: "Late job" }),
      task("tsk_2_b", { status: "In progress", assigneeStaffId: "stf_e2", assigneeName: "Anil Das", assigneeDesignation: "Electrician", title: "Fan in 5B" }),
      task("tsk_3_c", { status: "Done", doneAt: AT }),
    ] });
    const { user } = renderUI(<TasksView />);
    expect(screen.getByRole("tab", { name: /Open/ })).toHaveTextContent("(1)");
    expect(screen.getByRole("tab", { name: /In progress/ })).toHaveTextContent("(1)");
    expect(screen.getByRole("tab", { name: /All/ })).toHaveTextContent("(3)");
    expect(screen.getByRole("status")).toHaveTextContent("1 task is overdue.");
    expect(screen.getByText("Late job").closest("tr")).toHaveTextContent("Overdue");
    await user.click(screen.getByRole("tab", { name: /All/ }));
    await user.selectOptions(screen.getByLabelText("Designation"), "Electrician");
    expect(screen.getByText("Fan in 5B")).toBeInTheDocument();
    expect(screen.queryByText("Late job")).toBeNull();
  });

  it("assigns a task to an eligible staff member only", async () => {
    seed({ staff, stf_tasks: [] });
    const { user } = renderUI(<TasksView />);
    await user.click(screen.getByRole("button", { name: /Assign task/ }));
    const d = dialog("Assign a task");
    const picker = field("Assign to", d);
    expect(within(picker).queryByText(/Mrs. Teacher/)).toBeNull();
    expect(within(picker).queryByText(/Mr. Driver/)).toBeNull();
    await user.selectOptions(field("Designation", d), "Electrician");
    expect(within(picker).queryByText(/Ravi Kumar/)).toBeNull();
    await user.click(within(d).getByRole("button", { name: "Save task" }));
    expect(writesTo("stf_tasks")).toHaveLength(0);
    await user.type(field("Task", d), "Replace the tube light");
    await user.type(field("Location", d), "Room 5B");
    await user.selectOptions(picker, "stf_e2");
    await user.selectOptions(field("Priority", d), "Urgent");
    await user.click(within(d).getByRole("button", { name: "Save task" }));
    const [w] = writesTo("stf_tasks");
    expect(w!.id).toMatch(/^tsk_\d+_[a-z0-9]+$/);
    expect(w!.data).toMatchObject({
      title: "Replace the tube light", location: "Room 5B", priority: "Urgent", dueDate: "2026-12-05", status: "Open",
      assigneeStaffId: "stf_e2", assigneeName: "Anil Das", assigneeDesignation: "Electrician", createdBy: "admin_uid", createdByName: "Test School",
    });
    expect(w!.data).not.toHaveProperty("dueTime");
  });

  it("opens the task from ?id=, shows the timeline and cancels with a reason", async () => {
    seed({ staff, stf_tasks: [task("tsk_1_a", { status: "In progress", startedAt: "2026-12-04T05:00:00.000Z" })] });
    setUrl("/tasks?id=tsk_1_a");
    const { user } = renderUI(<TasksView />);
    const d = dialog("Fix the tap");
    expect(within(d).getByText("Assigned to Ravi Kumar by Office")).toBeInTheDocument();
    expect(within(d).getByText("Started")).toBeInTheDocument();
    expect(within(d).queryByRole("button", { name: "Mark done" })).toBeNull();
    await user.click(within(d).getByRole("button", { name: "Cancel task" }));
    const c = dialog("Cancel this task?");
    expect(within(c).getByRole("button", { name: "Cancel task" })).toBeDisabled();
    await user.type(field("Reason", c), "Vendor fixed it");
    await user.click(within(c).getByRole("button", { name: "Cancel task" }));
    expect(getRow("stf_tasks", "tsk_1_a")).toMatchObject({ status: "Cancelled", cancelReason: "Vendor fixed it" });
  });
});

describe("staff portal /me/tasks", () => {
  it("the assignee starts and completes own task with a note", async () => {
    authState.user = { id: "u1", email: "ravi@school.test", organizationName: "Test School", schoolId: "sch_test", role: "staff", staffRole: "general_staff", staffId: "stf_e1", name: "Ravi Kumar" };
    seed({ staff, stf_tasks: [task("tsk_1_a")] });
    setUrl("/me/tasks?id=tsk_1_a");
    const { user } = renderUI(<PortalTasksView />);
    expect(screen.queryByRole("button", { name: /Assign task/ })).toBeNull();
    const d = dialog("Fix the tap");
    expect(within(d).queryByRole("button", { name: "Edit" })).toBeNull();
    await user.click(within(d).getByRole("button", { name: "Start" }));
    expect(getRow("stf_tasks", "tsk_1_a")).toMatchObject({ status: "In progress", startedAt: NOW.toISOString() });
    await user.click(within(dialog("Fix the tap")).getByRole("button", { name: "Mark done" }));
    const m = dialog("Mark this task done?");
    await user.type(field("Note", m), "Washer replaced");
    await user.click(within(m).getByRole("button", { name: "Mark done" }));
    expect(getRow("stf_tasks", "tsk_1_a")).toMatchObject({ status: "Done", doneAt: NOW.toISOString(), doneNote: "Washer replaced" });
  });

  it("the principal manages tasks; teachers and crew get no Tasks link", () => {
    authState.user = { id: "pr", email: "p@school.test", organizationName: "Test School", schoolId: "sch_test", role: "staff", staffRole: "principal", staffId: "stf_pr" };
    seed({ staff, stf_tasks: [] });
    renderUI(<PortalTasksView />);
    expect(screen.getByRole("button", { name: /Assign task/ })).toBeInTheDocument();
    const has = (p: Parameters<typeof visibleLinks>[0]) => visibleLinks(p).some((l) => l.href === "/me/tasks");
    expect(has({ crew: false, teaching: false, canAddStaff: false, reviewer: false })).toBe(true);
    expect(has({ crew: false, teaching: true, canAddStaff: false, reviewer: false })).toBe(false);
    expect(has({ crew: true, teaching: false, canAddStaff: false, reviewer: false })).toBe(false);
  });
});
