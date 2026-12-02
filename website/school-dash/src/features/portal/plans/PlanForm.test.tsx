import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { field, fieldError, getRow, renderUI, router, rowsOf, screen, seed, uploads, within, writes } from "@/test/render";
import { PlanForm } from "./PlanForm";
import { base, teacher } from "./fixtures";

const NOW = new Date(2026, 10, 23, 12, 0); // Monday noon: today's P1 has passed
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

type Row = Record<string, unknown> & { sessions: Record<string, unknown>[]; review: Record<string, unknown> };
const sessions = () => within(screen.getByRole("list", { name: "Sessions" })).getAllByRole("listitem");

describe("New lesson plan", () => {
  it("creates a plan with outcomes, a timetable-dated session planned in detail and a file, as the app writes it", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanForm />);
    expect(field("Class")).toHaveValue("cls_10A");
    expect(screen.getByText("Your periods: Tue P2")).toBeInTheDocument();
    await user.selectOptions(field("Class"), "cls_10B");
    expect(field("Subject")).toHaveValue("Mathematics");
    expect(screen.getByText("Your periods: Mon P1 · Wed P3")).toBeInTheDocument();
    await user.type(field("Title"), "Circles");
    await user.type(field("Textbook reference"), "NCERT Ch 10");
    await user.type(screen.getByLabelText("Students will be able to…"), "Define a tangent{Enter}");
    await user.type(screen.getByLabelText("Students will be able to…"), "Prove the tangent theorem");

    await user.click(screen.getByRole("button", { name: "Add a session" }));
    expect(sessions()[0]).toHaveTextContent("WED25Session 1 · Period 3 · 10:15 AMTap to plan this session");
    await user.click(screen.getByRole("button", { name: "Plan session 1" }));
    const dlg = screen.getByRole("dialog", { name: "Session 1" });
    expect(field("Period", dlg)).toHaveValue("P3");
    await user.type(field("Focus", dlg), "Tangent at a point");
    await user.selectOptions(within(dlg).getByLabelText("Minutes"), "15");
    await user.type(within(dlg).getByLabelText("Step, e.g. Warm-up quiz"), "Warm-up quiz{Enter}");
    await user.type(within(dlg).getByLabelText("Step, e.g. Warm-up quiz"), "Proof");
    await user.type(field("Homework", dlg), "Ex 10.1");
    await user.click(within(dlg).getByRole("button", { name: "Save session" }));
    expect(sessions()[0]).toHaveTextContent("Tangent at a point2 steps · 30 min · Homework");

    await user.upload(screen.getByLabelText("Attach files"), new File(["%PDF"], "notes.pdf", { type: "application/pdf" }));
    expect(screen.getByText("1 KB · uploads on save")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Save plan/ }));

    expect(await screen.findByText("Lesson plan saved")).toBeInTheDocument();
    expect(uploads).toEqual([{ path: expect.stringMatching(/^schools\/sch_test\/lesson-plans\/[^/]+\/mat_/), size: 4, type: "application/pdf" }]);
    expect(writes).toHaveLength(1);
    const created = rowsOf<Row>("ls_plans").find((p) => p.title === "Circles")!;
    expect(created).toEqual({
      id: expect.stringMatching(/^ls__/), code: "LP-M10B-04", cls: "10-B", classId: "cls_10B", subject: "Mathematics", title: "Circles", chapter: "NCERT Ch 10", summary: "",
      outcomes: ["Define a tangent", "Prove the tangent theorem"],
      sessions: [{ id: "s1", date: "2026-11-25", slot: "P3", focus: "Tangent at a point", activities: [{ title: "Warm-up quiz", mins: 15 }, { title: "Proof", mins: 15 }], homework: "Ex 10.1", status: "planned", note: "", taughtAt: "" }],
      attachments: [{ name: "notes.pdf", size: "", kind: "file", url: `https://files.test/${uploads[0]!.path}`, path: uploads[0]!.path, contentType: "application/pdf", bytes: 4 }],
      draft: false, review: { state: "none", note: "", by: "", at: "", submittedAt: "" }, copiedFrom: "", stage: "active", sessionCount: 1, taughtCount: 0,
      teacherId: "stf_1", ord: NOW.getTime() * 1000, updatedAt: expect.any(String), updatedBy: expect.any(String),
    });
    expect(router.push).toHaveBeenCalledWith(`/me/plans/${created.id}`);
  });

  it("asks for a title and a session; a draft needs no session", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanForm />);
    await user.type(field("Title"), "ab");
    await user.click(screen.getByRole("button", { name: /Save plan/ }));
    expect(await screen.findByText("Please fix the highlighted fields")).toBeInTheDocument();
    expect(fieldError("Title")).toBe("Enter a title (min 3 characters)");
    expect(screen.getByText("Add at least one session")).toBeInTheDocument();
    expect(writes).toHaveLength(0);
    await user.type(field("Title"), "c");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Saved as draft")).toBeInTheDocument();
    expect(rowsOf<Row>("ls_plans").find((p) => p.title === "abc")).toMatchObject({ draft: true, stage: "draft", sessions: [], cls: "10-A", code: "LP-M10A-04" });
  });

  it("adds five undated sessions when the class is not in the timetable, and removes one", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanForm />);
    await user.selectOptions(field("Class"), "cls_9A");
    expect(screen.getByText("Not in your timetable — you will pick session dates")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add 5" }));
    expect(await screen.findByText("No Science periods for 9-A in your timetable — pick dates yourself.")).toBeInTheDocument();
    expect(sessions()).toHaveLength(5);
    expect(sessions()[4]).toHaveTextContent("NODATESession 5");
    expect(screen.queryByRole("button", { name: "Re-date" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove session 2" }));
    expect(sessions()).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Add a session" }));
    expect(sessions()[4]).toHaveTextContent("Session 5"); // id s2 is free again but the row is fifth
  });
});

describe("Edit lesson plan", () => {
  it("keeps the changes-asked note, re-dates open sessions and saves the whole plan", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanForm editId="ls_c" />);
    expect(field("Title")).toHaveValue("Polynomials");
    await user.click(screen.getByRole("button", { name: "Re-date" }));
    expect(sessions()[0]).toHaveTextContent("WED25");
    await user.clear(field("Title"));
    await user.type(field("Title"), "Polynomials II");
    await user.click(screen.getByRole("button", { name: /Save plan/ }));
    expect(await screen.findByText("Lesson plan saved")).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: "update", coll: "ls_plans", id: "ls_c" });
    const row = getRow<Row>("ls_plans", "ls_c")!;
    expect(row).toMatchObject({ title: "Polynomials II", teacherId: "stf_1", draft: false, review: { state: "changes", note: "Add an activity for weak learners", by: "Mrs Rao (HOD)" } });
    expect(row.sessions[0]).toMatchObject({ id: "s1", date: "2026-11-25", slot: "P3", focus: "Zeroes" });
    expect(router.push).toHaveBeenCalledWith("/me/plans/ls_c");
  });

  it("an approved plan goes back to not sent; taught sessions cannot be removed; files can be removed", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<PlanForm editId="ls_a" />);
    expect(screen.queryByRole("button", { name: "Remove session 1" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Taught sessions stay")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove roots.pdf" }));
    await user.click(screen.getByRole("button", { name: "Remove outcome 1" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Saved as draft")).toBeInTheDocument();
    expect(getRow<Row>("ls_plans", "ls_a")).toMatchObject({ draft: true, stage: "draft", attachments: [], outcomes: ["Use the formula"], code: "LP-M10B-01" });

    const approved = renderUI(<PlanForm editId="ls_d" />);
    await approved.user.click(within(approved.container).getByRole("button", { name: /Save plan/ }));
    expect(await screen.findByText("Lesson plan saved")).toBeInTheDocument();
    expect(getRow<Row>("ls_plans", "ls_d")!.review).toEqual({ state: "none", note: "", by: "", at: "", submittedAt: "" });
  });

  it("says when the plan does not exist", () => {
    teacher(); seed(base);
    renderUI(<PlanForm editId="nope" />);
    expect(screen.getByText("Lesson plan not found")).toBeInTheDocument();
  });
});
