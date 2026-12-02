import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_UID, field, fieldError, getRow, renderUI, router, rowsOf, screen, seed, within, writes } from "@/test/render";
import { TestForm } from "./TestForm";
import { base, teacher, test } from "./fixtures";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 23, 12, 0)); });
afterEach(() => vi.useRealTimers());

const sheet = () => screen.getByRole("dialog");

describe("Create test", () => {
  it("builds a paper and publishes it the way the app writes, with the parents' notice", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<TestForm />);
    expect(screen.getByRole("heading", { name: "Create test" })).toBeInTheDocument();
    expect(field("Class")).toHaveValue("10-B");
    expect(within(field("Subject")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Mathematics", "Physics"]);

    // publishing needs a valid form and at least one question
    await user.click(screen.getByRole("button", { name: "Publish" }));
    expect(fieldError("Assessment title")).toBe("Enter a title (min 3 characters)");
    expect(await screen.findByText("Please fix the highlighted fields")).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    await user.type(field("Assessment title"), "Trig ratios");
    await user.selectOptions(field("Assessment type"), "Quiz");
    await user.selectOptions(field("Subject"), "Physics");
    await user.clear(field("Duration (mins)"));
    await user.type(field("Duration (mins)"), "30");
    await user.clear(field("Pass cutoff (marks)"));
    await user.type(field("Pass cutoff (marks)"), "2");
    await user.click(screen.getByRole("button", { name: "Publish" }));
    expect(screen.getAllByText("Add at least one question before publishing").length).toBeGreaterThan(0);

    // a multiple-choice question: the sheet's checks, then the correct key
    await user.click(screen.getByRole("button", { name: /Multiple choice/ }));
    expect(sheet()).toHaveAccessibleName("Add multiple choice question");
    await user.click(within(sheet()).getByRole("button", { name: "Add question" }));
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("Enter the question prompt");
    await user.type(field("Question prompt"), "sin 30° + cos 60° =");
    await user.type(field("Option A"), "1");
    await user.click(within(sheet()).getByRole("button", { name: "Add question" }));
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("Provide at least two options");
    await user.type(field("Option B"), "1/2");
    await user.click(screen.getByRole("radio", { name: "Option C is correct" }));
    await user.click(within(sheet()).getByRole("button", { name: "Add question" }));
    expect(within(sheet()).getByRole("alert")).toHaveTextContent("The correct key must have text");
    await user.click(screen.getByRole("radio", { name: "Option A is correct" }));
    await user.click(within(sheet()).getByRole("button", { name: "Add question" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // a short answer in section B, worth 3
    await user.click(screen.getByRole("button", { name: /Sec B: Short/ }));
    await user.click(screen.getByRole("button", { name: /Short answer/ }));
    expect(field("Marks")).toHaveValue("3");
    expect(field("Section")).toHaveValue("B");
    await user.type(field("Question prompt"), "Define tangent");
    await user.click(within(sheet()).getByRole("button", { name: "Add question" }));

    // duplicate then delete the copy; edit the first one's marks
    await user.click(screen.getByRole("button", { name: "Duplicate question 2" }));
    expect(screen.getAllByRole("article")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Delete question 3" }));
    await user.click(screen.getByRole("button", { name: "Edit question 1" }));
    expect(sheet()).toHaveAccessibleName("Edit question");
    await user.clear(field("Marks"));
    await user.type(field("Marks"), "2");
    await user.click(within(sheet()).getByRole("button", { name: "Save question" }));
    expect(screen.getByRole("group", { name: "Questions" })).toHaveTextContent("5 marks");
    expect(screen.getByLabelText("Paper summary")).toHaveTextContent("Total marks52 questionsDuration30mTimed sessionCutoff240% min pass");
    expect(screen.getByLabelText("End window")).toHaveTextContent("10:00 AM");

    await user.click(screen.getByRole("switch", { name: "5-minute grace period" }));
    await user.click(screen.getByRole("button", { name: "Publish" }));
    expect(writes.map((w) => w.coll)).toEqual(["ts_tests", "ts_notices"]);
    const created = rowsOf<Record<string, unknown>>("ts_tests").find((t) => t.title === "Trig ratios")!;
    expect(created).toEqual({
      id: expect.stringMatching(/^ts__/), code: "TEST-PHYS10B-05", title: "Trig ratios", cls: "10-B", classId: "cls_10B", subject: "Physics", type: "Quiz", status: "upcoming",
      date: "2026-11-24", time: "09:30", duration: 30, students: 3, cutoff: 40, proctor: true, grace: false, notify: true, nq: 2, results: null,
      questions: [
        { id: expect.stringMatching(/^q_/), section: "A", type: "MCQ", prompt: "sin 30° + cos 60° =", marks: 2, options: ["1", "1/2", "", ""], correct: 0 },
        { id: expect.stringMatching(/^q_/), section: "B", type: "Short Answer", prompt: "Define tangent", marks: 3, options: [], correct: 0 },
      ],
      ord: new Date(2026, 10, 23, 12, 0).getTime() * 1000, teacherId: "stf_1", updatedAt: expect.any(String), updatedBy: ADMIN_UID,
    });
    expect(rowsOf("ts_notices")).toEqual([{ id: expect.stringMatching(/^ts__/), text: 'Test "Trig ratios" scheduled for Class 10-B', at: new Date(2026, 10, 23, 12, 0).toISOString(), ord: expect.any(Number), teacherId: "stf_1", updatedAt: expect.any(String), updatedBy: ADMIN_UID }]);
    expect(await screen.findByText("Test published")).toBeInTheDocument();
    expect(router.push).toHaveBeenCalledWith(`/me/tests/${created.id}`);
  });

  it("saves a draft without a notice; the cutoff is checked against the paper; true / false keeps two fixed options", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<TestForm />);
    await user.selectOptions(field("Class"), "9-A");
    expect(field("Subject")).toHaveValue("Science");
    await user.type(field("Assessment title"), "Plant cells");
    await user.click(screen.getByRole("button", { name: /True \/ False/ }));
    await user.type(field("Question prompt"), "Cells have walls");
    await user.click(screen.getByRole("radio", { name: "False" }));
    await user.click(within(sheet()).getByRole("button", { name: "Add question" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(fieldError("Pass cutoff (marks)")).toBe("Max 1"); // the 18-mark default is over the paper's total
    expect(writes).toHaveLength(0);
    await user.clear(field("Pass cutoff (marks)"));
    await user.type(field("Pass cutoff (marks)"), "1");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(writes.map((w) => w.coll)).toEqual(["ts_tests"]);
    const created = rowsOf<Record<string, unknown>>("ts_tests").find((t) => t.title === "Plant cells")!;
    expect(created).toMatchObject({ status: "draft", cls: "9-A", subject: "Science", code: "TEST-SCIE9A-05", students: 1, cutoff: 100, nq: 1,
      questions: [{ type: "True / False", options: ["True", "False"], correct: 1, marks: 1, section: "A" }] });
    expect(await screen.findByText("Draft saved")).toBeInTheDocument();
  });

  it("refuses a subject outside the teaching profile", async () => {
    teacher(); seed({ ...base, ts_tests: [test("x", { status: "draft", subject: "History", questions: [] })] });
    const { user } = renderUI(<TestForm editId="x" />);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findAllByText("Select an assigned class and a subject listed in your teaching profile.")).not.toHaveLength(0);
    expect(writes).toHaveLength(0);
  });
});

describe("Edit test", () => {
  it("fills the form and saves an upcoming test, keeping its code, students and status", async () => {
    teacher(); seed(base);
    const { user } = renderUI(<TestForm editId="up" />);
    expect(screen.getByRole("heading", { name: "Edit test" })).toBeInTheDocument();
    expect(screen.getByText("TEST-MATH10B-up")).toBeInTheDocument();
    expect(field("Assessment title")).toHaveValue("Test up");
    expect(field("Pass cutoff (marks)")).toHaveValue("2");
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/me/tests/up");
    await user.clear(field("Assessment title"));
    await user.type(field("Assessment title"), "Test up (revised)");
    await user.click(screen.getByRole("switch", { name: "Notify parents & students" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: "update", coll: "ts_tests", id: "up" });
    expect(getRow("ts_tests", "up")).toMatchObject({ title: "Test up (revised)", code: "TEST-MATH10B-up", students: 42, status: "upcoming", cutoff: 50, notify: false, ord: 5000, nq: 2 });
    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    expect(router.push).toHaveBeenCalledWith("/me/tests/up");
  });

  it("does not edit a live test, and says when a test is missing", () => {
    teacher(); seed(base);
    const { unmount } = renderUI(<TestForm editId="live" />);
    expect(screen.getByText("This test can no longer be edited")).toBeInTheDocument();
    unmount();
    renderUI(<TestForm editId="nope" />);
    expect(screen.getByText("Test not found")).toBeInTheDocument();
  });
});
