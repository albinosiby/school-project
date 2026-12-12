import { describe, expect, it } from "vitest";
import { ExamDetailPage } from "./ExamDetailPage";
import { ScheduleManager } from "./ScheduleManager";
import { ReportCards } from "./ReportCards";
import { markFingerprint } from "../../../../functions/examAssessment";
import { callableCalls, dialog, field, renderUI, screen, seed, setUrl, within } from "@/test/render";
import type { Candidate, Cycle, Mark, Paper } from "./types";

const cycle = { id: "c1", title: "Annual Examination", academicYear: "2026-27", start: "2026-12-01", end: "2026-12-10", status: "Scheduled", publicationState: "published", resultRules: { requireApproval: true } } as Cycle;
const paper = { id: "p1", cycleId: "c1", subject: "English", code: "ENG", internalType: "Internal", invigilator: "", marksEntered: false, grade: "10", classIds: ["cls_10A"], studentIds: ["s1"], date: "2026-12-02", start: "09:00", duration: 2, theory: 80, internal: 20, venue: "Hall 1", status: "Scheduled", published: [], setupVersion: 1, setupPublished: true } as Paper;
const candidate = { id: "cand_s1", studentId: "s1", name: "Student One", grn: "ADM1", grade: "10", section: "A", cls: "10-A", classId: "cls_10A", roll: "1" } as Candidate;
function base() { seed({ exm_cycles: [cycle], exm_papers: [paper], exm_candidates: [candidate], classes: [{ id: "cls_10A", grade: "10", section: "A" }] }); }

describe("Examination operations", () => {
  it("opens the exam with its seven tabs: no setup button, no assessment, verification or reports tab", () => {
    base(); setUrl("/exams/c1", { id: "c1" }); renderUI(<ExamDetailPage />);
    expect(screen.getByRole("heading", { name: "Annual Examination" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Overview", "Participants", "Timetable", "Invigilation", "Marks Entry", "Results", "Activity Log"]);
    expect(screen.getByRole("tabpanel", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByText("2026-27 · 01 Dec 2026 – 10 Dec 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Unit Test|Examination details|View exam setup/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Verified \/ remaining|Entry window/i)).not.toBeInTheDocument();
  });
  it("shows the workflow stage from exm_cycles.stage", () => {
    seed({ exm_cycles: [{ ...cycle, end: "2026-01-10", start: "2026-01-01", stage: "scheduled" }], exm_papers: [paper], exm_candidates: [candidate] });
    setUrl("/exams/c1", { id: "c1" }); renderUI(<ExamDetailPage />);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
  });
  it("reads Teacher submission from the sheet, not att_exam_state", () => {
    const sheet = { id: "p1__cls_10A", cycleId: "c1", paperId: "p1", classId: "cls_10A", classLabel: "10-A", subject: "English", grade: "10", ownerId: "stf_9", ownerName: "Sheet Owner", status: "Returned", version: 1, rosterIds: ["s1"],
      summary: { total: 1, entered: 0, absent: 0, medical: 0, exempt: 0, outOfRange: 0, highest: null, lowest: null, mean: null } };
    seed({ exm_cycles: [{ ...cycle, end: "2026-01-10", start: "2026-01-01", stage: "entry" }], exm_papers: [paper], exm_candidates: [candidate], exm_sheets: [sheet], att_exam_state: [{ id: "p1@cls_10A", status: "Submitted" }] });
    setUrl("/exams/c1", { id: "c1" }); renderUI(<ExamDetailPage />);
    expect(screen.getByText("Marks entry open")).toBeInTheDocument();
    expect(screen.getByText("Returned")).toBeInTheDocument();
    expect(screen.queryByText("Submitted")).not.toBeInTheDocument();
    expect(screen.getByText("Sheet Owner")).toBeInTheDocument();
  });
  it("shows only included participants in the cycle participant tab", () => {
    base(); seed({ exm_candidates: [{ ...candidate, id: "cand_excluded", studentId: "excluded", name: "Excluded Student" }] });
    setUrl("/exams/c1?tab=participants", { id: "c1" }); renderUI(<ExamDetailPage />);
    expect(screen.getByText("Student One")).toBeInTheDocument(); expect(screen.queryByText("Excluded Student")).not.toBeInTheDocument();
  });
  it("lists participants by roll number, links each to the student's page, and finds one by admission number", async () => {
    seed({ exm_cycles: [cycle], exm_papers: [{ ...paper, studentIds: undefined }], classes: [{ id: "cls_10A", grade: "10", section: "A" }],
      exm_candidates: [{ ...candidate, id: "cand_s2", studentId: "s2", name: "Zed", grn: "ADM2", roll: "#10A-02" }, { ...candidate, name: "Yara", grn: "ADM1", roll: "#10A-01" }, { ...candidate, id: "cand_s3", studentId: "s3", name: "Abel", grn: "ADM3", roll: "#10A-10" }] });
    setUrl("/exams/c1?tab=participants", { id: "c1" }); const { user } = renderUI(<ExamDetailPage />);
    expect(screen.getAllByRole("link", { name: /^Roll \d+: open/ }).map((a) => a.textContent)).toEqual(["1", "2", "10"]);
    expect(screen.getByRole("link", { name: "Zed" })).toHaveAttribute("href", "/students/s2");
    expect(screen.getByRole("link", { name: "Roll 2: open Zed" })).toHaveAttribute("href", "/students/s2");
    await user.type(screen.getByLabelText("Search…"), "ADM3");
    expect(screen.getByRole("link", { name: "Abel" })).toBeInTheDocument(); expect(screen.queryByRole("link", { name: "Zed" })).not.toBeInTheDocument();
  });
  it("with a grade in the address, shows that grade only and keeps the grade when the tab changes", () => {
    seed({ exm_cycles: [{ ...cycle, title: "Annual Examination · Senior" }], exm_papers: [paper, { ...paper, id: "p2", grade: "9", classIds: ["cls_9A"], studentIds: ["s2"], subject: "Maths" }],
      exm_candidates: [candidate, { ...candidate, id: "cand_s2", studentId: "s2", name: "Student Two", grade: "9", cls: "9-A", classId: "cls_9A" }] });
    setUrl("/exams/c1?tab=participants&grade=9", { id: "c1" }); renderUI(<ExamDetailPage />);
    expect(screen.getByRole("heading", { name: "Annual Examination · Grade 9" })).toBeInTheDocument();
    expect(screen.getByText("Student Two")).toBeInTheDocument(); expect(screen.queryByText("Student One")).not.toBeInTheDocument();
  });
  it("requires a reason, then sends a revision-checked postponement to the server", async () => {
    base(); const { user } = renderUI(<ScheduleManager cycle={cycle} papers={[paper]} allPapers={[paper]} />);
    await user.click(screen.getByRole("button", { name: "Change schedule" }));
    const d = dialog("Change paper schedule");
    await user.selectOptions(field("Action", d), "Postponed");
    await user.click(within(d).getByRole("button", { name: "Confirm change" }));
    expect(within(d).getByRole("alert")).toHaveTextContent("reason"); expect(callableCalls).toHaveLength(0);
    await user.type(field("Reason", d), "School closed due to flooding");
    await user.click(within(d).getByRole("button", { name: "Confirm change" }));
    expect(await screen.findByText("Examination postponed; history saved")).toBeInTheDocument();
    expect(callableCalls[0]).toEqual(["manageExamination", expect.objectContaining({ action: "schedule", cycleId: "c1", changes: [expect.objectContaining({ paperId: "p1", revision: 0, scheduleStatus: "Postponed" })] })]);
  });
  it("disables consolidated preview until the source marks are verified", () => {
    base(); renderUI(<ReportCards cycle={cycle} papers={[paper]} candidates={[candidate]} marks={[]} />);
    expect(screen.getByRole("button", { name: "Generate result preview" })).toBeDisabled();
    expect(screen.getByText("0 / 1 students ready")).toBeInTheDocument();
  });
  it("enables a preview for complete verified marks without publishing subject results", async () => {
    base(); const mark = { id: "m1", paperId: "p1", candId: "cand_s1", theory: 60, internal: 15, verified: true, medical: false } as Mark;
    mark.verificationFingerprint = markFingerprint(mark, paper);
    const { user } = renderUI(<ReportCards cycle={cycle} papers={[paper]} candidates={[candidate]} marks={[mark]} />);
    await user.click(screen.getByRole("button", { name: "Generate result preview" }));
    expect(await screen.findByText("Report workflow updated")).toBeInTheDocument();
    expect(callableCalls[0]).toEqual(["manageExamination", expect.objectContaining({ action: "prepare", classId: "cls_10A" })]);
  });
  it("sets and clears the last date for marks entry on the Marks Entry tab", async () => {
    base(); setUrl("/exams/c1?tab=marks", { id: "c1" }); const { user } = renderUI(<ExamDetailPage />);
    const input = screen.getByLabelText("Last date for marks entry");
    await user.type(input, "2026-12-20");
    await user.click(screen.getByRole("button", { name: "Save last date" }));
    expect(await screen.findByText(/Last date for marks entry set/)).toBeInTheDocument();
    expect(callableCalls[0]).toEqual(["manageExamination", expect.objectContaining({ action: "entryDeadline", cycleId: "c1", date: "2026-12-20" })]);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(await screen.findByText("Marks entry last date removed")).toBeInTheDocument();
    expect(callableCalls[1]).toEqual(["manageExamination", expect.objectContaining({ action: "entryDeadline", cycleId: "c1", date: "" })]);
  });
});
