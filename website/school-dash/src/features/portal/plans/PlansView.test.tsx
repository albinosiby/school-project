import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, getRow, renderUI, screen, seed, within, writes } from "@/test/render";
import { PlansView } from "./PlansView";
import { ProgressLog } from "./ProgressLog";
import { base, teacher } from "./fixtures";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 23, 12, 0)); });
afterEach(() => vi.useRealTimers());

const card = (title: string) => screen.getByRole("link", { name: `Plan ${title}` });
const cards = () => screen.queryAllByRole("link", { name: /^Plan / }).map((l) => l.getAttribute("aria-label"));

describe("Lesson plans list", () => {
  it("shows the counts, today's lessons and the active plans with progress and the next session", () => {
    teacher(); seed(base);
    renderUI(<PlansView />);
    expect(screen.getByText("2 active • 1 draft")).toBeInTheDocument();
    const todays = screen.getByRole("region", { name: "Today's lessons" });
    expect(todays).toHaveTextContent("Period 1 · 08:30 AM • 10-B Mathematics");
    expect(todays).toHaveTextContent("Factorisation");
    expect(todays).toHaveTextContent("Quadratic Equations • Session 2 of 3");
    expect(screen.getAllByRole("button", { pressed: false }).concat(screen.getAllByRole("button", { pressed: true })).map((b) => b.textContent))
      .toEqual(expect.arrayContaining(["Active 2", "Drafts 1", "In review 1", "Completed 1"]));
    expect(cards()).toEqual(["Plan Polynomials", "Plan Quadratic Equations"]); // the app sorts an undated next session first
    expect(card("Quadratic Equations")).toHaveAttribute("href", "/me/plans/ls_a");
    expect(card("Quadratic Equations")).toHaveTextContent("10-B • Mathematics • NCERT Ch 4");
    expect(card("Quadratic Equations")).toHaveTextContent("1 of 3 taught");
    expect(card("Quadratic Equations")).toHaveTextContent("Next: Today • Period 1 · 08:30 AM");
    expect(card("Polynomials")).toHaveTextContent("Changes asked");
    expect(card("Polynomials")).toHaveTextContent("Next: No date");
    expect(screen.queryByText("Someone else's plan")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "New plan" })[0]).toHaveAttribute("href", "/me/plans/new");
    expect(screen.getByRole("link", { name: "Progress log" })).toHaveAttribute("href", "/me/plans/progress");
    expect(writes).toHaveLength(0);
  });

  it("switches tabs and searches", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlansView />);
    await user.click(screen.getByRole("button", { name: /^Drafts/ }));
    expect(cards()).toEqual(["Plan Cells"]);
    expect(card("Cells")).toHaveTextContent("Draft");
    await user.click(screen.getByRole("button", { name: /^Completed/ }));
    expect(cards()).toEqual(["Plan Triangles"]);
    expect(card("Triangles")).toHaveTextContent("Approved");
    expect(card("Triangles")).not.toHaveTextContent("Next:");
    await user.click(screen.getByRole("button", { name: /^Active/ }));
    await user.type(screen.getByPlaceholderText("Search chapters, classes or subjects…"), "LP-M10B");
    expect(cards()).toEqual(["Plan Quadratic Equations"]);
    expect(screen.getByRole("button", { name: /^Drafts/ })).toHaveTextContent("Drafts 0");
    await user.clear(screen.getByPlaceholderText("Search chapters, classes or subjects…"));
    await user.type(screen.getByPlaceholderText("Search chapters, classes or subjects…"), "zzz");
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
  });

  it("marks today's session taught with a note, writing the whole plan like the app", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlansView />);
    await user.click(screen.getByRole("button", { name: "Taught: Factorisation" }));
    const dlg = screen.getByRole("dialog", { name: "Mark as taught" });
    await user.type(within(dlg).getByLabelText(/How did it go/), "Finished the examples");
    await user.click(within(dlg).getByRole("button", { name: "Mark as taught" }));
    expect(await screen.findByText("Marked as taught")).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: "update", coll: "ls_plans", id: "ls_a" });
    const row = getRow<Record<string, unknown>>("ls_plans", "ls_a")!;
    expect((row.sessions as { status: string; note: string; taughtAt: string }[])[1]).toMatchObject({ status: "taught", note: "Finished the examples", taughtAt: new Date(2026, 10, 23, 12, 0).toISOString() });
    expect(row).toMatchObject({ teacherId: "stf_1", stage: "active", sessionCount: 3, taughtCount: 2, code: "LP-M10B-01", draft: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Today's lessons" })).getByLabelText("Taught")).toBeInTheDocument();
  });

  it("shows the empty state to a teacher without plans, and a note to non-teaching staff", () => {
    teacher(); seed({ ...base, ls_plans: [] });
    const { unmount } = renderUI(<PlansView />);
    expect(screen.getByText("No lesson plans yet")).toBeInTheDocument();
    unmount();
    authState.user = { ...authState.user!, role: "staff", staffId: "stf_7" };
    renderUI(<PlansView />);
    expect(screen.getByText("Only teachers have lesson plans")).toBeInTheDocument();
  });
});

describe("Syllabus progress log", () => {
  const syllabus = {
    tk_syllabus: [
      { id: "syl_10b", teacherId: "stf_1", cls: "Grade 10–B", subject: "Mathematics", hours: 12, labs: 2, lag: 0, note: "", ord: 2,
        topics: [{ name: "Quadratic Equations", done: 4, total: 4 }, { name: "Arithmetic Progressions", done: 2, total: 8 }] },
      { id: "syl_9a", teacherId: "stf_1", cls: "Grade 9–A", subject: "Science", hours: 3, labs: 1, lag: 2, remedial: "Remedial: 4 hrs conducted", note: "Sports week moved 2 periods.", ord: 1,
        topics: [{ name: "Cells", done: 0, total: 8 }] },
      { id: "syl_other", teacherId: "stf_2", cls: "Grade 8–A", subject: "Art", topics: [{ name: "Clay", done: 0, total: 2 }] },
    ],
  };

  it("shows the overall progress against the target and the division logs", () => {
    teacher(); seed({ ...base, ...syllabus, tk_syllabus_meta: [{ id: "tk_syllabus_meta_stf_1", teacherId: "stf_1", status: "draft", target: 80, due: "2026-12-04T17:00:00" }] });
    renderUI(<ProgressLog />);
    const overall = screen.getByRole("group", { name: "Overall progress" });
    expect(overall).toHaveTextContent("30%"); // 6 of 20 periods
    expect(overall).toHaveTextContent("-50% vs target (80%)");
    expect(overall).toHaveTextContent("Due Dec 4");
    expect(overall).toHaveTextContent("15h logged • 3 lab & practical sessions");
    expect(overall).toHaveTextContent("Draft • not submitted");
    expect(screen.getByText("2 cohorts")).toBeInTheDocument();
    const ten = screen.getByRole("group", { name: "Grade 10–B Mathematics" });
    expect(ten).toHaveTextContent("On schedule");
    expect(ten).toHaveTextContent("12h taught • 2 practical labs");
    expect(within(ten).getByLabelText("Quadratic Equations complete")).toHaveTextContent("4/4 (100%)");
    expect(within(ten).getByRole("button", { name: "Log 1 period for Arithmetic Progressions" })).toHaveTextContent("25% (2/8)2 periods done6 remaining • click to log 1");
    const nine = screen.getByRole("group", { name: "Grade 9–A Science" });
    expect(nine).toHaveTextContent("Minor lag (-2 periods)");
    expect(nine).toHaveTextContent("Remedial: 4 hrs conducted");
    expect(nine).toHaveTextContent("Sports week moved 2 periods.");
    expect(screen.queryByText("Grade 8–A")).not.toBeInTheDocument();
  });

  it("logs a period on a topic: one more done and one more hour", async () => {
    teacher(); seed({ ...base, ...syllabus });
    const { user } = renderUI(<ProgressLog />);
    await user.click(screen.getByRole("button", { name: "Log 1 period for Arithmetic Progressions" }));
    expect(await screen.findByText("Logged 1 period for Arithmetic Progressions")).toBeInTheDocument();
    expect(writes).toEqual([{ op: "update", coll: "tk_syllabus", id: "syl_10b", data: {
      topics: [{ name: "Quadratic Equations", done: 4, total: 4 }, { name: "Arithmetic Progressions", done: 3, total: 8 }], hours: 13, teacherId: "stf_1",
      updatedAt: expect.any(String), updatedBy: expect.any(String),
    } }]);
  });

  it("submits to the VP (creating the teacher's meta doc) and withdraws", async () => {
    teacher(); seed({ ...base, ...syllabus });
    const { user } = renderUI(<ProgressLog />);
    expect(screen.getByRole("group", { name: "Overall progress" })).toHaveTextContent("vs target (80%)");
    await user.click(screen.getByRole("button", { name: "Submit to VP for approval" }));
    expect(await screen.findByText("Progress log submitted to VP")).toBeInTheDocument();
    expect(getRow("tk_syllabus_meta", "tk_syllabus_meta_stf_1")).toMatchObject({
      id: "tk_syllabus_meta_stf_1", status: "submitted", submittedAt: new Date(2026, 10, 23, 12, 0).toISOString(), teacherId: "stf_1", ord: new Date(2026, 10, 23, 12, 0).getTime() * 1000,
    });
    expect(screen.getByRole("group", { name: "Overall progress" })).toHaveTextContent("Pending VP approval");
    await user.click(screen.getByRole("button", { name: "Withdraw submission" }));
    expect(await screen.findByText("Submission withdrawn")).toBeInTheDocument();
    expect(writes.at(-1)).toMatchObject({ op: "update", coll: "tk_syllabus_meta", id: "tk_syllabus_meta_stf_1", data: { status: "draft", submittedAt: null, teacherId: "stf_1" } });
  });

  it("says when there are no division logs", () => {
    teacher(); seed(base);
    renderUI(<ProgressLog />);
    expect(screen.getByText("No division logs yet")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Overall progress" })).toHaveTextContent("0%");
  });
});
