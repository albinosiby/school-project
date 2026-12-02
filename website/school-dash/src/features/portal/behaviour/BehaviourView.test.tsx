import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, dialog, field, getRow, renderUI, router, rowsOf, screen, seed, setUrl, uploads, within, writes, writesTo } from "@/test/render";
import { base, signInTeacher } from "../classes/testFixtures";
import { BehaviourView } from "./BehaviourView";
import { NewLogForm } from "./NewLogForm";
import BehaviourPage from "../../../app/(portal)/me/behaviour/page";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 23, 12, 0)); });
afterEach(() => vi.useRealTimers());

const log = (id: string, extra: Record<string, unknown> = {}) => ({
  id, studentId: "stu_1", classId: "cls_10B", kind: "praise", badge: "Peer Tutoring", context: "Algebra revision", note: "Coached two classmates", merits: 10,
  teacher: "Anita", at: "2026-11-23T05:00:00.000Z", status: "Logged to Dossier", teacherId: "stf_1", ...extra,
});
const world = () => ({
  ...base(),
  cl_behaviour: [
    log("bh_1", { at: new Date(2026, 10, 23, 9, 0).toISOString() }),
    log("bh_2", { studentId: "stu_2", kind: "flag", badge: "Late Arrival", context: "Assembly", note: "Late three times", merits: 0, at: "2026-11-20T03:00:00.000Z", attachment: "note.pdf", attachmentUrl: "https://files.test/note.pdf" }),
    log("bh_3", { kind: "note", badge: "Parent Conversation", note: "Spoke to the father", merits: 0, at: "2026-11-01T03:00:00.000Z", notify: true, status: "Parent notified", deliveredTo: 2 }),
    log("bh_9a", { classId: "cls_9A", studentId: "stu_9" }),
    log("bh_other", { teacherId: "stf_2", note: "Someone else's" }),
  ],
  cl_badges: [{ id: "bdg_1", name: "Kind Heart", kind: "praise", category: "Helping Hand", icon: "empathy", theme: "Emerald Growth", merits: 2, custom: true, teacherId: "stf_1", ord: -1 }],
});
const cards = () => within(screen.getByRole("list", { name: "Conduct timeline" })).getAllByRole("article").map((a) => a.getAttribute("aria-label"));

describe("Behaviour log", () => {
  it("shows the class's records with the weekly pulse, newest first, and only the teacher's own", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<BehaviourView />);
    expect(screen.getByText("Class 10-B · 2 students")).toBeInTheDocument();
    const pulse = screen.getByRole("region", { name: "Weekly conduct pulse" });
    expect(pulse).toHaveTextContent("3 records · 10 merits awarded");
    expect(pulse).toHaveTextContent("1Praise this week1Flags this week67%Positive");
    expect(cards()).toEqual(["Praise for Aarav Mehta", "Guidance flag for Bina Rao", "Pastoral note for Aarav Mehta"]);
    const first = screen.getByRole("article", { name: "Praise for Aarav Mehta" });
    expect(first).toHaveTextContent("Peer Tutoring+10 merits");
    expect(first).toHaveTextContent("Algebra revisionCoached two classmates");
    expect(first).toHaveTextContent("Anita • 3h ago");
    expect(within(first).getByRole("link", { name: "Aarav Mehta" })).toHaveAttribute("href", "/me/classes/cls_10B/students/stu_1");
    expect(within(screen.getByRole("article", { name: "Guidance flag for Bina Rao" })).getByRole("link", { name: "note.pdf" })).toHaveAttribute("href", "https://files.test/note.pdf");
    expect(screen.queryByText("Someone else's")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New log" })).toHaveAttribute("href", "/me/behaviour/new?classId=cls_10B");

    await user.click(screen.getByRole("tab", { name: /Guidance flags/ }));
    expect(cards()).toEqual(["Guidance flag for Bina Rao"]);
    await user.click(screen.getByRole("tab", { name: /All records/ }));
    await user.click(screen.getByRole("button", { name: "Newest first" }));
    expect(cards()[0]).toBe("Pastoral note for Aarav Mehta");
    await user.type(screen.getByPlaceholderText(/Search student/), "father");
    expect(cards()).toEqual(["Pastoral note for Aarav Mehta"]);

    await user.click(screen.getByRole("button", { name: "Class 9-A" }));
    expect(screen.getByText("Class 9-A · 1 students")).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("scopes to one student, sends a record to the parent app, takes one back and deletes one after confirming", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<BehaviourView classId="cls_10B" studentId="stu_1" />);
    expect(screen.getByText("Class 10-B · 2 students · Aarav Mehta")).toBeInTheDocument();
    expect(cards()).toEqual(["Praise for Aarav Mehta", "Pastoral note for Aarav Mehta"]);
    expect(screen.getByRole("link", { name: "New log" })).toHaveAttribute("href", "/me/behaviour/new?classId=cls_10B&studentId=stu_1");

    const shared = screen.getByRole("article", { name: "Pastoral note for Aarav Mehta" });
    expect(shared).toHaveTextContent("Sent to 2 parent logins");
    expect(screen.getByRole("article", { name: "Praise for Aarav Mehta" })).toHaveTextContent("Not shared with parents");
    await user.click(screen.getByRole("button", { name: "Notify parent for Aarav Mehta" }));
    expect(getRow("cl_behaviour", "bh_1")).toMatchObject({ status: "Parent notified", notify: true });
    expect(screen.getByText("Sent to the parent app")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Praise for Aarav Mehta" })).toHaveTextContent("Sending to the parent app…");
    await user.click(screen.getAllByRole("button", { name: "Remove from the parent app for Aarav Mehta" })[0]!);
    expect(getRow("cl_behaviour", "bh_1")).toMatchObject({ status: "Logged to Dossier", notify: false });
    expect(screen.getByText("Removed from the parent app")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Delete log for Aarav Mehta" })[1]!);
    expect(dialog("Delete log?")).toHaveTextContent("also from the parent app");
    await user.click(within(dialog("Delete log?")).getByRole("button", { name: "Delete" }));
    expect(getRow("cl_behaviour", "bh_3")).toBeUndefined();
    expect(writesTo("cl_behaviour").map((w) => w.op)).toEqual(["update", "update", "delete"]);

    await user.click(screen.getByRole("button", { name: "Show the whole class" }));
    expect(cards()).toEqual(["Praise for Aarav Mehta", "Guidance flag for Bina Rao"]);
  });

  it("reads the class and student from the URL", () => {
    signInTeacher(); seed(world());
    setUrl("/me/behaviour?classId=cls_9A");
    renderUI(<BehaviourPage />);
    expect(screen.getByText("Class 9-A · 1 students")).toBeInTheDocument();
  });

  it("tells a non-teaching account the page is for teachers", () => {
    authState.user = { ...authState.user!, role: "staff", staffId: "stf_7" };
    renderUI(<BehaviourView />);
    expect(screen.getByText("Only teachers keep behaviour logs")).toBeInTheDocument();
  });
});

describe("New log", () => {
  it("validates, then publishes a praise record with badge merits, options and uploaded evidence", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<NewLogForm classId="cls_10B" studentId="stu_2" />);
    expect(field("Student")).toHaveValue("stu_2");
    expect(screen.getByRole("group", { name: "Recent students" })).toHaveTextContent("Aarav MehtaBina Rao");
    const badges = screen.getByRole("group", { name: "Badges" });
    expect(within(badges).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Academic Leadership", "Peer Tutoring", "Creative Problem Solver", "Consistent Diligence", "Punctuality Star", "Kind Heartcustom",
    ]);

    await user.click(screen.getByRole("button", { name: /Publish/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Select a badge");
    await user.click(within(badges).getByRole("button", { name: "Academic Leadership" }));
    expect(within(screen.getByRole("group", { name: "Merits" })).getByRole("button", { name: "+10" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /Publish/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Add an observation note");

    await user.type(field("Activity / subject context"), "Science fair");
    await user.type(field("Observation note"), "Led the group project");
    await user.click(screen.getByRole("switch", { name: "Nominate for monthly star" }));
    await user.upload(screen.getByLabelText("Evidence file"), new File(["x"], "photo.jpg", { type: "image/jpeg" }));
    expect(screen.getByText("photo.jpg")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Publish/ }));

    expect(uploads).toHaveLength(1);
    const row = rowsOf<Record<string, unknown>>("cl_behaviour").find((r) => r.studentId === "stu_2" && r.badge === "Academic Leadership")!;
    expect(uploads[0]!.path).toBe(`schools/sch_test/behaviour/stf_1/${String(row.id)}/${new Date(2026, 10, 23, 12, 0).getTime()}_photo.jpg`);
    expect(row.attachmentPath).toBe(uploads[0]!.path);
    expect(row).toMatchObject({
      classId: "cls_10B", kind: "praise", context: "Science fair", note: "Led the group project", merits: 10, teacher: "Anita", status: "Logged to Dossier",
      notify: false, dossier: true, nominated: true, attachment: "photo.jpg", teacherId: "stf_1", at: new Date(2026, 10, 23, 12, 0).toISOString(),
    });
    expect(String(row.attachmentUrl)).toMatch(/^https:\/\/files.test\//);
    expect(router.push).toHaveBeenCalledWith("/me/behaviour?classId=cls_10B&studentId=stu_2");
  });

  it("logs a guidance flag without merits and creates a custom badge", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<NewLogForm classId="cls_10B" studentId="stu_1" />);
    await user.click(screen.getByRole("button", { name: "Custom badge" }));
    const d = dialog("Create custom badge");
    await user.click(within(d).getByRole("button", { name: "Create & apply" }));
    expect(d).toHaveTextContent("Enter a badge name");
    await user.type(field("Badge name", d), "Science Star");
    await user.click(within(d).getByRole("radio", { name: "rocket" }));
    await user.click(within(d).getByRole("button", { name: "+15" }));
    expect(within(d).getByRole("group", { name: "Badge preview" })).toHaveTextContent("Science StarAcademic Excellence · Class 10-B · +15 merits");
    await user.click(within(d).getByRole("button", { name: "Create & apply" }));
    expect(rowsOf("cl_badges").find((b) => b.name === "Science Star")).toMatchObject({ kind: "praise", icon: "rocket", merits: 15, custom: true, teacherId: "stf_1" });
    expect(screen.getByRole("button", { name: /Science Star/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("group", { name: "Merits" })).getByRole("button", { name: "+15" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("radio", { name: "Guidance flag" }));
    expect(screen.queryByRole("group", { name: "Merits" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Late Arrival" }));
    await user.type(field("Observation note"), "Late again");
    expect(screen.getByRole("switch", { name: "Notify parent" })).toHaveAttribute("aria-checked", "false");
    await user.click(screen.getByRole("switch", { name: "Notify parent" }));
    await user.click(screen.getByRole("button", { name: /Publish/ }));
    expect(rowsOf("cl_behaviour").find((r) => r.badge === "Late Arrival" && r.studentId === "stu_1")).toMatchObject({ kind: "flag", merits: 0, context: "General", status: "Parent notified", notify: true, attachment: null });
  });
});
