import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, getRow, renderUI, router, rowsOf, screen, seed, within, writes } from "@/test/render";
import { TestsView } from "./TestsView";
import { TestDetail } from "./TestDetail";
import { base, teacher } from "./fixtures";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 23, 12, 0)); });
afterEach(() => vi.useRealTimers());

const card = (title: string) => screen.getByRole("article", { name: `Test ${title}` });

describe("Online tests list", () => {
  it("shows the teacher's tests with tabs, counts and the app's card lines", () => {
    teacher(); seed(base);
    renderUI(<TestsView />);
    expect(screen.getByText("1 upcoming • 1 live")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["All4", "Live1", "Upcoming1", "Drafts1", "Completed1"]);
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Test Draft paper", "Test Test up", "Test Quadratics quiz", "Test Unit Test 3"]);
    expect(card("Test up")).toHaveTextContent("Tomorrow, 09:30 AM");
    expect(card("Test up")).toHaveTextContent("2 Questions • 45 Mins • Timed Quiz");
    expect(card("Test up")).toHaveTextContent("Class 10-B (42 students enrolled)");
    expect(card("Quadratics quiz")).toHaveTextContent("Live now");
    expect(card("Quadratics quiz")).toHaveTextContent("3 MCQs");
    expect(within(card("Unit Test 3")).getByLabelText("Results")).toHaveTextContent("40/42Submitted71%Average3Highest1Lowest");
    expect(within(card("Test up")).getByRole("link", { name: /Edit/ })).toHaveAttribute("href", "/me/tests/up/edit");
    expect(within(card("Quadratics quiz")).queryByRole("link", { name: /Edit/ })).not.toBeInTheDocument();
    expect(within(card("Quadratics quiz")).queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    expect(within(card("Unit Test 3")).getByRole("link", { name: /Results/ })).toHaveAttribute("href", "/me/tests/done");
    expect(screen.queryByText("Not mine")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create test" })).toHaveAttribute("href", "/me/tests/new");
    expect(writes).toHaveLength(0);
  });

  it("filters by tab and search", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<TestsView />);
    await user.click(screen.getByRole("tab", { name: /Completed/ }));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    await user.click(screen.getByRole("tab", { name: /All/ }));
    await user.type(screen.getByPlaceholderText(/Search tests/), "science");
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Test Draft paper"]);
    await user.type(screen.getByPlaceholderText(/Search tests/), "zzz");
    expect(screen.getByText("No tests found")).toBeInTheDocument();
  });

  it("starts, ends, reuses and deletes the way the app writes", async () => {
    teacher(); seed(base);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = renderUI(<TestsView />);
    await user.click(within(card("Test up")).getByRole("button", { name: /Start now/ }));
    expect(writes[0]).toMatchObject({ op: "update", coll: "ts_tests", id: "up", data: { status: "live", startedAt: "2026-11-23T06:30:00.000Z", teacherId: "stf_1" } });
    expect(await screen.findByText("Test is now live")).toBeInTheDocument();

    await user.click(within(card("Quadratics quiz")).getByRole("button", { name: /End test/ }));
    expect(getRow("ts_tests", "live")).toMatchObject({ status: "completed", results: { submitted: 2, avg: 50, high: 2, low: 1 } });

    await user.click(within(card("Unit Test 3")).getByRole("button", { name: /Reuse/ }));
    const copy = rowsOf<Record<string, unknown>>("ts_tests").find((t) => t.title === "Unit Test 3 (Copy)")!;
    expect(copy).toMatchObject({ id: expect.stringMatching(/^ts__/), status: "draft", results: null, code: "TEST-10B-5", cls: "10-B", teacherId: "stf_1", ord: expect.any(Number) });
    expect(await screen.findByText("Copied as a draft")).toBeInTheDocument();

    await user.click(within(card("Draft paper")).getByRole("button", { name: "Delete Draft paper" }));
    expect(getRow("ts_tests", "dr")).toBeUndefined();
    expect(writes.map((w) => w.op)).toEqual(["update", "update", "set", "delete"]);
  });

  it("does nothing when the end is not confirmed", async () => {
    teacher(); seed(base);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user } = renderUI(<TestsView />);
    await user.click(within(card("Quadratics quiz")).getByRole("button", { name: /End test/ }));
    expect(writes).toHaveLength(0);
  });

  it("tells a non-teaching staff member the page is for teachers", () => {
    authState.user = { ...authState.user!, role: "staff", staffId: "stf_7" };
    renderUI(<TestsView />);
    expect(screen.getByText("Only teachers have online tests")).toBeInTheDocument();
  });
});

describe("Test detail", () => {
  it("shows the results, the settings and the paper with the correct keys", () => {
    teacher(); seed(base);
    renderUI(<TestDetail id="done" />);
    expect(screen.getByRole("heading", { name: "Unit Test 3" })).toBeInTheDocument();
    const results = screen.getByRole("region", { name: "Results" });
    expect(results).toHaveTextContent("71%class average");
    expect(results).toHaveTextContent("Pass mark 2/4 (50%)");
    expect(results).toHaveTextContent("40/42Submitted2Not submitted3/4Highest1/4Lowest");
    expect(screen.getByLabelText("Schedule and settings")).toHaveTextContent("Mon, 16 Nov 2026");
    expect(screen.getByLabelText("Schedule and settings")).toHaveTextContent("09:30 AM – 10:15 AM");
    const secA = screen.getByRole("region", { name: "Section A" });
    expect(secA).toHaveTextContent("Q1. Prompt q1 [1]");
    expect(within(secA).getByText(/1\/2/)).toHaveTextContent("B. 1/2 (correct)");
    expect(screen.getByRole("region", { name: "Section B" })).toHaveTextContent("Q2. Explain roots [3]Short answer");
    expect(screen.getByRole("button", { name: /Reuse test/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Edit/ })).not.toBeInTheDocument();
  });

  it("reuses into a draft and opens it for editing", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<TestDetail id="done" />);
    await user.click(screen.getByRole("button", { name: /Reuse test/ }));
    const copy = rowsOf<Record<string, unknown>>("ts_tests").find((t) => t.title === "Unit Test 3 (Copy)")!;
    expect(router.push).toHaveBeenCalledWith(`/me/tests/${copy.id}/edit`);
  });

  it("lists each student's graded answers and lets the teacher mark short answers", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<TestDetail id="done" />);
    const list = screen.getByRole("region", { name: "Student results" });
    expect(list).toHaveTextContent("1 of 42 submitted • 1 short answer to mark");
    await user.click(within(list).getByLabelText("Result of Aarav Mehta"));
    expect(list).toHaveTextContent("A. 1");
    expect(list).toHaveTextContent("Two equal roots");
    await user.type(screen.getByLabelText("Marks for Q2 of Aarav Mehta"), "2");
    await user.click(within(list).getByRole("button", { name: "Save" }));
    expect(getRow("ts_test_results", "done_stu_1")).toMatchObject({ manual: { q2: 2 }, score: 2, pending: 0, percent: 50, teacherId: "stf_1" });
    expect(await screen.findByText("Marks saved")).toBeInTheDocument();
  });

  it("shows submissions while the test is live", () => {
    teacher(); seed(base);
    renderUI(<TestDetail id="live" />);
    const list = screen.getByRole("region", { name: "Student results" });
    expect(list).toHaveTextContent("2 of 42 submitted");
    expect(list).not.toHaveTextContent("Not mine");
  });

  it("says when the test is not there", () => {
    teacher(); seed(base);
    renderUI(<TestDetail id="other" />);
    expect(screen.getByText("Test not found")).toBeInTheDocument();
  });
});
