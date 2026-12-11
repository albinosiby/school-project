import { describe, expect, it } from "vitest";
import { DashboardView } from "./DashboardView";
import { addDays, TODAY } from "./data";
import { dayName } from "./logic";
import { dialog, field, fieldError, renderUI, screen, seed, within, writes, writesTo } from "@/test/render";

const block = (name: string) => screen.getByRole("region", { name });
const fact = (label: string) => within(block("Today at school")).getByText(label).parentElement as HTMLElement;

describe("Today at school", () => {
  it("today's attendance uses each class's latest submitted record (contract 9), and lists the classes not marked", () => {
    seed({ students: [{ id: "s1", status: "Active", classId: "cls_8A" }, { id: "s2", status: "Active", classId: "cls_9B" }],
      classes: [{ id: "cls_8A", grade: "8", section: "A" }, { id: "cls_9B", grade: "9", section: "B" }],
      ops_attendance: [
        { id: `${TODAY}_cls_8A_1`, date: TODAY, classId: "cls_8A", period: 1, total: 40, marks: { a: "A", b: "A", c: "E" }, submitted: true, updatedAt: "2026-01-01T03:00:00Z" },
        { id: `${TODAY}_cls_8A_2`, date: TODAY, classId: "cls_8A", period: 2, total: 40, marks: { a: "A" }, submitted: true, updatedAt: "2026-01-01T04:00:00Z" },
        { id: `${TODAY}_cls_8A_3`, date: TODAY, classId: "cls_8A", period: 3, total: 40, marks: {}, submitted: false, updatedAt: "2026-01-01T05:00:00Z" },
      ] });
    renderUI(<DashboardView />);
    expect(within(fact("Student attendance")).getByText("97.5%")).toBeInTheDocument();
    expect(within(fact("Student attendance")).getByText("1 absent")).toBeInTheDocument();
    expect(within(fact("Classes marked")).getByText("1 to mark")).toBeInTheDocument();
    expect(within(block("Today at school")).getByRole("link", { name: "9-B" })).toHaveAttribute("href", "/classes/cls_9B");
    expect(within(block("Today at school")).queryByRole("link", { name: "8-A" })).not.toBeInTheDocument();
  });

  it("shows staff on leave, periods needing cover and today's exam papers", () => {
    seed({
      staff: [{ id: "stf_1", name: "Mr. Verma", status: "Active", department: "Science", role: "TGT" }, { id: "stf_2", name: "Ms. Iyer", status: "Active", department: "English", role: "TGT" }],
      staff_leaves: [{ id: "l1", staffId: "stf_1", from: TODAY, to: TODAY, status: "Approved", type: "Casual Leave", days: 1, reason: "x" }],
      ops_periods: [{ id: "p1", classId: "cls_8C", grade: "8", section: "C", day: dayName(TODAY), period: 3, subject: "Science", teacher: "Mr. Verma", teacherId: "stf_1", room: "" }],
      exm_papers: [
        { id: "pp1", cycleId: "cyc1", grade: "8", subject: "Mathematics", date: TODAY, start: "13:30" },
        { id: "pp2", cycleId: "cyc1", grade: "9", subject: "English", date: addDays(TODAY, 1), start: "09:30" },
        { id: "pp3", cycleId: "cyc1", grade: "7", subject: "Hindi", date: TODAY, start: "09:30", scheduleStatus: "Cancelled" },
      ],
    });
    renderUI(<DashboardView />);
    expect(within(fact("Staff checked in")).getByText("1 on leave")).toBeInTheDocument();
    expect(within(fact("Periods needing cover")).getByText("1")).toBeInTheDocument();
    const exam = within(block("Today at school")).getByRole("link", { name: /Grade 8 · Mathematics/ });
    expect(exam).toHaveAttribute("href", "/exams/cyc1");
    expect(exam).toHaveTextContent("1:30 PM");
    expect(screen.queryByText(/English/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Hindi/)).not.toBeInTheDocument();
  });

  it("says so when there is no exam today", () => {
    renderUI(<DashboardView />);
    expect(screen.getByText("No exam papers today.")).toBeInTheDocument();
  });
});

describe("Fees summary", () => {
  it("adds up collections, outstanding and overdue, and lists the overdue accounts, largest first", () => {
    seed({
      fee_payments: [{ id: "pay1", amount: 1500, date: TODAY }, { id: "pay2", amount: 500, date: `${TODAY.slice(0, 7)}-01` }, { id: "pay3", amount: 900, date: addDays(`${TODAY.slice(0, 7)}-01`, -1) }],
      fee_invoices: [
        { id: "i1", student: "Asha Nair", grade: "8", section: "A", balance: 5000, status: "Partial", due: addDays(TODAY, -3) },
        { id: "i2", student: "Rahul Das", grade: "9", section: "B", balance: 7000, status: "Overdue" },
        { id: "i3", student: "Meera Pillai", grade: "7", section: "A", balance: 900, status: "Pending", due: addDays(TODAY, 400) },
      ],
    });
    renderUI(<DashboardView />);
    const f = within(block("Fees summary"));
    const fig = (label: string | RegExp) => f.getByText(label).parentElement as HTMLElement;
    expect(fig("Collected today")).toHaveTextContent(TODAY.endsWith("-01") ? "₹2,000" : "₹1,500");
    expect(fig(/^Collected in /)).toHaveTextContent("₹2,000");
    expect(fig("Outstanding")).toHaveTextContent("₹12,900");
    expect(fig("Overdue")).toHaveTextContent("₹12,000");
    expect(f.getByText("Overdue accounts (2)")).toBeInTheDocument();
    const rows = f.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Rahul Das");
    expect(rows[1]).toHaveTextContent("Asha Nair");
    expect(f.queryByText("Meera Pillai")).not.toBeInTheDocument();
    expect(f.getByText("14%")).toBeInTheDocument(); // 2,000 of 2,000 + 12,000
  });
});

describe("Dashboard layout", () => {
  it("has quick actions, and no number tiles or admissions overview", () => {
    renderUI(<DashboardView />);
    const q = within(screen.getByRole("navigation", { name: "Quick actions" }));
    expect(q.getByRole("link", { name: "Admit student" })).toHaveAttribute("href", "/admissions");
    expect(q.getByRole("link", { name: "Collect fee" })).toHaveAttribute("href", "/fees");
    expect(q.getByRole("link", { name: "Send circular" })).toHaveAttribute("href", "/communication");
    expect(q.getByRole("link", { name: "Assign task" })).toHaveAttribute("href", "/tasks");
    expect(screen.queryByText("Admissions overview")).not.toBeInTheDocument();
    expect(screen.queryByText("Admissions Enquiries")).not.toBeInTheDocument();
    expect(screen.queryByText("Pending Approvals")).not.toBeInTheDocument();
  });
});

describe("Urgent operational alerts", () => {
  it("are derived from leaves, the timetable, substitutions, invoices and buses, and link to the fix", () => {
    seed({
      staff: [{ id: "stf_1", name: "Mr. Verma", status: "Active", department: "Science", role: "TGT" }],
      staff_leaves: [{ id: "l1", staffId: "stf_1", from: TODAY, to: TODAY, status: "Approved", type: "Casual Leave", days: 1, reason: "x" }],
      ops_periods: [
        { id: "p1", classId: "cls_8C", grade: "8", section: "C", day: dayName(TODAY), period: 3, subject: "Science", teacher: "Mr. Verma", teacherId: "stf_1", room: "" },
        { id: "p2", classId: "cls_9A", grade: "9", section: "A", day: dayName(TODAY), period: 5, subject: "Physics", teacher: "Mr. Verma", teacherId: "stf_1", room: "" },
      ],
      ops_substitutions: [{ id: `sub_${TODAY}_cls_9A_5`, date: TODAY, day: dayName(TODAY), period: 5, classId: "cls_9A", subject: "Physics", absentTeacherId: "stf_1", substituteTeacherId: "stf_9", status: "Assigned" }],
      fee_invoices: [{ id: "i1", balance: 5000, status: "Overdue" }],
      tr_buses: [{ id: "bus_01", number: "14", routeName: "Route 4B", status: "Maintenance", studentCount: 5 }],
    });
    renderUI(<DashboardView />);
    expect(screen.getByText("SUBSTITUTE REQUIRED")).toBeInTheDocument();
    expect(screen.getByText("P3")).toBeInTheDocument();
    expect(screen.getByText("Mr. Verma is on leave: Gr 8-C Science needs cover.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Assign cover/ }).closest("a")).toHaveAttribute("href", `/classes/cls_8C?tab=timetable&date=${TODAY}`);
    expect(screen.getByText("₹5,000 is overdue across 1 invoice.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open fees/ }).closest("a")).toHaveAttribute("href", "/fees");
    expect(screen.getByText("Route 4B: 5 students need another bus.")).toBeInTheDocument();
    expect(screen.getByText("3 Actions")).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("shows the empty state when nothing needs attention", () => {
    renderUI(<DashboardView />);
    expect(screen.getByText("No operational alerts right now.")).toBeInTheDocument();
  });
});

describe("Quick Notice (header)", () => {
  it("needs a title and a message, then posts one bell row", async () => {
    const { user } = renderUI(<DashboardView />);
    await user.click(screen.getByRole("button", { name: /Quick Notice/ }));
    const d = dialog("Quick Notice");
    await user.type(field("Title", d), "Water supply");
    await user.click(within(d).getByRole("button", { name: "Send Notice" }));
    expect(fieldError("Message", d)).toBe("Title and message are required");
    expect(writes).toHaveLength(0);
    await user.type(field("Message", d), "No water in Block B till noon");
    await user.click(within(d).getByRole("button", { name: "Send Notice" }));
    expect(await screen.findByText(/Notice published to the school apps/)).toBeInTheDocument();
    expect(writesTo("com_notices")[0]!.data).toMatchObject({ category: "General", title: "Water supply", body: "No water in Block B till noon", status: "Published", audience: "All School", channels: ["Mobile App"], read: 0 });
  });
});
