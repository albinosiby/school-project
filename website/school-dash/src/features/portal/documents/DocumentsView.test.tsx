import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, dialog, field, getRow, renderUI, rowsOf, screen, seed, setUrl, within, writes, writesTo } from "@/test/render";
import { base, signInTeacher } from "../classes/testFixtures";
import { DocumentsView } from "./DocumentsView";
import DocumentsPage from "../../../app/(portal)/me/documents/page";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 23, 12, 0)); });
afterEach(() => vi.useRealTimers());

const req = (id: string, extra: Record<string, unknown> = {}) => ({
  id, studentId: "stu_1", doc: "Birth Certificate", due: "2026-11-30", priority: "Normal", note: "Self-attested", notify: true, status: "pending",
  createdAt: "2026-11-20T05:00:00.000Z", teacherId: "stf_1", ...extra,
});
const world = () => ({
  ...base(),
  cl_doc_requests: [
    req("dr_1"), req("dr_2", { studentId: "stu_2", doc: "Medical Fitness Certificate", due: "2026-11-20", priority: "Urgent", note: "" }),
    req("dr_3", { doc: "Previous Marksheet", status: "received", receivedAt: "2026-11-22T05:00:00.000Z" }),
    req("dr_9a", { studentId: "stu_9" }), req("dr_other", { teacherId: "stf_2", doc: "Not mine" }),
  ],
});
const open = () => within(screen.getByRole("list", { name: "Open requests" })).getAllByRole("article").map((a) => a.getAttribute("aria-label"));

describe("Document requests", () => {
  it("lists the class's open requests (overdue first), received ones and the roster", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<DocumentsView />);
    expect(screen.getByText("Class 10-B · 2 students")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Summary" })).toHaveTextContent("0To check2Pending1Overdue1Received");
    expect(open()).toEqual(["Medical Fitness Certificate for Bina Rao", "Birth Certificate for Aarav Mehta"]);
    expect(screen.getByRole("article", { name: "Medical Fitness Certificate for Bina Rao" })).toHaveTextContent("OverdueDue 20 Nov 2026Urgent");
    expect(screen.getByRole("article", { name: "Birth Certificate for Aarav Mehta" })).toHaveTextContent("PendingDue 30 Nov 2026");
    expect(screen.queryByText("Not mine")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Received/ }));
    expect(screen.getByRole("article", { name: "Previous Marksheet for Aarav Mehta" })).toHaveTextContent("ReceivedOn 22 Nov 2026");
    await user.click(screen.getByRole("tab", { name: /Students/ }));
    const students = screen.getByRole("list", { name: "Students" });
    expect(within(students).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["BRBina RaoRoll 11 openRequest", "AMAarav MehtaRoll 21 openRequest"]);
    await user.click(within(students).getByRole("button", { name: "Aarav Mehta Roll 2" }));
    expect(screen.getByText("Class 10-B · 2 students · Aarav Mehta")).toBeInTheDocument();
    expect(open()).toEqual(["Birth Certificate for Aarav Mehta"]);
    expect(writes).toHaveLength(0);
  });

  it("requests a document from a student's guardians after validating it", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<DocumentsView classId="cls_10B" studentId="stu_1" />);
    await user.click(screen.getByRole("button", { name: "Request document" }));
    const d = dialog("Request document");
    expect(field("Student", d)).toHaveValue("stu_1");
    expect(field("Due date", d)).toHaveValue("2026-11-30");
    await user.selectOptions(field("Document", d), "Birth Certificate");
    await user.click(within(d).getByRole("button", { name: "Save request" }));
    expect(d).toHaveTextContent("This document is already requested");
    await user.selectOptions(field("Document", d), "Other");
    await user.type(field("Document name", d), "Bonafide certificate");
    await user.click(within(d).getByRole("radio", { name: "Urgent" }));
    await user.type(field("Note to the guardians", d), "Needed for the scholarship");
    await user.click(within(d).getByRole("button", { name: "Save request" }));
    expect(rowsOf("cl_doc_requests").find((r) => r.doc === "Bonafide certificate")).toMatchObject({
      studentId: "stu_1", due: "2026-11-30", priority: "Urgent", note: "Needed for the scholarship", notify: true, status: "pending", teacherId: "stf_1",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(open()).toEqual(["Birth Certificate for Aarav Mehta", "Bonafide certificate for Aarav Mehta"]);
  });

  it("marks a request received (with the app's vault entry) and cancels one", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<DocumentsView />);
    await user.click(screen.getByRole("button", { name: "Mark Birth Certificate received for Aarav Mehta" }));
    expect(getRow("cl_doc_requests", "dr_1")).toMatchObject({ status: "received" });
    expect(rowsOf("cl_documents")).toEqual([expect.objectContaining({ studentId: "stu_1", title: "Birth Certificate", group: "KYC & Board Records", tag: "RECEIVED", teacherId: "stf_1" })]);
    await user.click(screen.getByRole("button", { name: "Cancel Medical Fitness Certificate request for Bina Rao" }));
    await user.click(within(dialog("Cancel request?")).getByRole("button", { name: "Cancel request" }));
    expect(getRow("cl_doc_requests", "dr_2")).toBeUndefined();
    expect(writesTo("cl_doc_requests").map((w) => w.op)).toEqual(["update", "delete"]);
    expect(screen.getByText("No open requests")).toBeInTheDocument();
  });

  it("lets the teacher switch off the guardians' notification", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<DocumentsView classId="cls_10B" studentId="stu_1" />);
    await user.click(screen.getByRole("button", { name: "Request document" }));
    const d = dialog("Request document");
    await user.selectOptions(field("Document", d), "Transfer Certificate");
    await user.click(within(d).getByRole("switch", { name: "Notify the guardians" }));
    await user.click(within(d).getByRole("button", { name: "Save request" }));
    expect(rowsOf("cl_doc_requests").find((r) => r.doc === "Transfer Certificate")).toMatchObject({ notify: false });
  });

  it("shows the guardian's upload first, then asks again with a reason or marks it received with the files", async () => {
    signInTeacher();
    const w = world();
    w.cl_doc_requests.push(req("dr_up", {
      studentId: "stu_2", doc: "Aadhaar Card Copy", due: "2026-12-05", status: "submitted",
      submission: { files: [{ name: "aadhaar.jpg", url: "https://files.test/aadhaar.jpg", path: "schools/sch_test/doc-requests/dr_up/1_aadhaar.jpg", type: "image/jpeg", size: 5 }], note: "Front side", submittedAt: "2026-11-22T05:00:00.000Z" },
    }));
    seed(w);
    const { user } = renderUI(<DocumentsView />);
    expect(screen.getByRole("group", { name: "Summary" })).toHaveTextContent("1To check");
    expect(open()[0]).toBe("Aadhaar Card Copy for Bina Rao");
    const card = screen.getByRole("article", { name: "Aadhaar Card Copy for Bina Rao" });
    expect(card).toHaveTextContent("UploadedOn 22 Nov 2026");
    expect(within(card).getByRole("link", { name: "aadhaar.jpg" })).toHaveAttribute("href", "https://files.test/aadhaar.jpg");
    expect(card).toHaveTextContent("Guardian: “Front side”");

    await user.click(screen.getByRole("button", { name: "Ask again for Aadhaar Card Copy from Bina Rao" }));
    const d = dialog("Ask again");
    await user.click(within(d).getByRole("button", { name: "Ask again" }));
    expect(d).toHaveTextContent("Say what needs to change");
    await user.type(field("What needs to change", d), "Please send the back side too");
    await user.click(within(d).getByRole("button", { name: "Ask again" }));
    expect(getRow("cl_doc_requests", "dr_up")).toMatchObject({ status: "reupload", reuploadNote: "Please send the back side too", askedAgainAt: new Date(2026, 10, 23, 12, 0).toISOString() });
    expect(screen.getByRole("article", { name: "Aadhaar Card Copy for Bina Rao" })).toHaveTextContent("Asked again: Please send the back side too");

    await user.click(screen.getByRole("button", { name: "Mark Aadhaar Card Copy received for Bina Rao" }));
    expect(getRow("cl_doc_requests", "dr_up")).toMatchObject({ status: "received" });
    expect(rowsOf("cl_documents")).toEqual([expect.objectContaining({ title: "Aadhaar Card Copy", meta: "Uploaded by the guardian", files: [expect.objectContaining({ name: "aadhaar.jpg" })] })]);
  });

  it("opens a student's requests from the URL", () => {
    signInTeacher(); seed(world());
    setUrl("/me/documents?studentId=stu_9");
    renderUI(<DocumentsPage />);
    expect(screen.getByText("Class 9-A · 1 students · Nine A")).toBeInTheDocument();
  });

  it("tells a non-teaching account the page is for teachers", () => {
    authState.user = { ...authState.user!, role: "staff", staffId: "stf_7" };
    renderUI(<DocumentsView />);
    expect(screen.getByText("Only teachers request documents")).toBeInTheDocument();
  });
});
