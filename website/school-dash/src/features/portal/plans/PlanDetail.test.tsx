import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRow, renderUI, router, rowsOf, screen, seed, within, writes } from "@/test/render";
import { PlanDetail } from "./PlanDetail";
import { base, teacher } from "./fixtures";

const NOW = new Date(2026, 10, 23, 12, 0);
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

type Row = Record<string, unknown> & { sessions: Record<string, unknown>[]; review: Record<string, unknown> };
const session = (n: number) => screen.getByRole("listitem", { name: `Session ${n}` });

describe("Lesson plan detail", () => {
  it("shows the plan, its outcomes, sessions on a timeline and attachments", () => {
    teacher(); seed(base);
    renderUI(<PlanDetail id="ls_a" />);
    expect(screen.getByText("LP-M10B-01")).toBeInTheDocument();
    const head = screen.getByRole("region", { name: "Plan" });
    expect(head).toHaveTextContent("10-B • Mathematics • NCERT Ch 4");
    expect(head).toHaveTextContent("Quadratic Equations");
    expect(head).toHaveTextContent("Roots by factorisation and the formula.");
    expect(head).toHaveTextContent("1 of 3 sessions taught");
    expect(screen.getByRole("region", { name: "Learning outcomes" })).toHaveTextContent("1Solve by factorising2Use the formula");
    expect(session(1)).toHaveTextContent("Session 1 • Wed 18 Nov • Period 3 · 10:15 AM");
    expect(session(1)).toHaveTextContent("Went well");
    expect(session(2)).toHaveTextContent("Session 2 • Today • Period 1 · 08:30 AM");
    expect(session(2)).toHaveTextContent("10′ Warm-up quiz25′ Examples");
    expect(session(2)).toHaveTextContent("Homework Ex 4.2 Q1-5");
    expect(within(session(1)).queryByRole("button", { name: /as taught/ })).not.toBeInTheDocument();
    expect(within(session(1)).getByRole("button", { name: "Mark session 1 as not taught" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /roots\.pdf/ })).toHaveAttribute("href", "https://files.test/lp/roots.pdf");
    expect(screen.getByRole("link", { name: /Edit/ })).toHaveAttribute("href", "/me/plans/ls_a/edit");
    expect(screen.getByRole("button", { name: /Send for review/ })).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("sends a plan for review", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanDetail id="ls_a" />);
    await user.click(screen.getByRole("button", { name: /Send for review/ }));
    expect(await screen.findByText("Sent for review")).toBeInTheDocument();
    const row = getRow<Row>("ls_plans", "ls_a")!;
    expect(row.review).toEqual({ state: "submitted", note: "", by: "", at: "", submittedAt: NOW.toISOString() });
    expect(row.draft).toBe(false);
    expect(screen.queryByRole("button", { name: /Send for review/ })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Plan" })).toHaveTextContent("In review");
  });

  it("shows the reviewer's note when changes were asked and sends the plan again", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanDetail id="ls_c" />);
    const note = screen.getByRole("note", { name: "Changes asked by Mrs Rao (HOD)" });
    expect(note).toHaveTextContent("Add an activity for weak learners");
    await user.click(screen.getByRole("button", { name: /Send again/ }));
    expect(await screen.findByText("Sent for review")).toBeInTheDocument();
    expect(getRow<Row>("ls_plans", "ls_c")!.review).toMatchObject({ state: "submitted", note: "", by: "" });
  });

  it("shows an approval note; a completed plan cannot be sent again", () => {
    teacher(); seed(base);
    renderUI(<PlanDetail id="ls_d" />);
    expect(screen.getByRole("note", { name: "Approved" })).toHaveTextContent("Nice plan");
    expect(screen.getByRole("region", { name: "Plan" })).toHaveTextContent("All sessions taught");
    expect(screen.queryByRole("button", { name: /Send/ })).not.toBeInTheDocument();
    expect(session(2)).toHaveTextContent("Session 2"); // skipped
  });

  it("marks a session taught, skips one and reopens one", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanDetail id="ls_a" />);
    await user.click(within(session(3)).getByRole("button", { name: "Mark session 3 as taught" }));
    await user.type(within(screen.getByRole("dialog", { name: "Mark as taught" })).getByLabelText(/How did it go/), "Done");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Mark as taught" }));
    expect(await screen.findByText("Marked as taught")).toBeInTheDocument();
    expect(getRow<Row>("ls_plans", "ls_a")!.sessions[2]).toMatchObject({ status: "taught", note: "Done", taughtAt: NOW.toISOString() });

    await user.click(within(session(2)).getByRole("button", { name: "Skip session 2" }));
    expect(await screen.findByText("Session skipped")).toBeInTheDocument();
    expect(getRow<Row>("ls_plans", "ls_a")).toMatchObject({ sessionCount: 2, taughtCount: 2, stage: "completed" });

    await user.click(within(session(1)).getByRole("button", { name: "Mark session 1 as not taught" }));
    expect(await screen.findByText("Session reopened")).toBeInTheDocument();
    expect(getRow<Row>("ls_plans", "ls_a")!.sessions[0]).toMatchObject({ status: "planned", taughtAt: "", note: "Went well" });
    expect(writes.map((w) => w.op)).toEqual(["update", "update", "update"]);
  });

  it("does not offer Mark as taught on a draft", () => {
    teacher(); seed(base);
    renderUI(<PlanDetail id="ls_b" />);
    expect(screen.queryByRole("button", { name: /as taught/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Send/ })).not.toBeInTheDocument();
  });

  it("copies to another section as a draft dated from that class's timetable", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanDetail id="ls_a" />);
    await user.click(screen.getByRole("button", { name: /Copy/ }));
    const dlg = screen.getByRole("dialog", { name: "Copy to another section" });
    expect(within(dlg).getAllByRole("button", { name: /Class/ }).map((b) => b.textContent)).toEqual(["Class 10-A2 students"]);
    await user.click(within(dlg).getByRole("button", { name: /Class 10-A/ }));
    expect(await screen.findByText("Copied to 10-A as a draft")).toBeInTheDocument();
    const copy = rowsOf<Row>("ls_plans").find((p) => p.copiedFrom === "ls_a")!;
    expect(copy.id).toMatch(/^ls__/);
    expect(copy).toMatchObject({ cls: "10-A", classId: "cls_10A", draft: true, stage: "draft", code: "LP-M10A-04", teacherId: "stf_1", review: { state: "none" }, title: "Quadratic Equations" });
    expect(copy.sessions.map((x) => [x.id, x.date, x.slot, x.status, x.focus])).toEqual([
      ["s1", "2026-11-24", "P2", "planned", "Standard form"], ["s2", "2026-12-01", "P2", "planned", "Factorisation"], ["s3", "2026-12-08", "P2", "planned", "Quadratic formula"],
    ]);
  });

  it("deletes after confirming and goes back to the list", async () => {
    teacher(); seed(base);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { user } = renderUI(<PlanDetail id="ls_a" />);
    await user.click(screen.getByRole("button", { name: /Delete/ }));
    expect(writes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: /Delete/ }));
    expect(confirm).toHaveBeenLastCalledWith('Delete lesson plan? "Quadratic Equations" and its sessions will be removed.');
    expect(writes).toEqual([{ op: "delete", coll: "ls_plans", id: "ls_a" }]);
    expect(router.push).toHaveBeenCalledWith("/me/plans");
  });

  it("never opens another teacher's plan", () => {
    teacher(); seed(base);
    renderUI(<PlanDetail id="ls_x" />);
    expect(screen.getByText("Lesson plan not found")).toBeInTheDocument();
  });
});
