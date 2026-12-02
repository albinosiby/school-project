import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, dialog, field, getRow, renderUI, screen, seed, setUrl, within, writes, writesTo } from "@/test/render";
import { base, leave, signInTeacher } from "../classes/testFixtures";
import { MedicalSlipsView } from "./MedicalSlipsView";
import MedicalSlipsPage from "../../../app/(portal)/me/medical-slips/page";

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 23, 12, 0)); });
afterEach(() => vi.useRealTimers());

const med = (id: string, studentId: string, classId: string, extra: Record<string, unknown> = {}) =>
  leave(id, studentId, classId, { cat: "medical", type: "Medical Leave", reason: "Viral fever", from: "2026-11-18", to: "2026-11-20", days: 3, appliedOn: "2026-11-21", ...extra });
const world = () => {
  const b = base();
  return {
    ...b,
    student_leaves: [
      ...b.student_leaves,
      med("md_1", "stu_1", "cls_10B", { attachmentName: "cert.pdf", attachment: { name: "cert.pdf", url: "https://files.test/cert.pdf", path: "schools/s/leave-slips/cls_10B/stu_1/1_cert.pdf", type: "application/pdf", size: 2048 } }),
      med("md_2", "stu_2", "cls_10B", { appliedOn: "2026-11-19", attachmentName: "scan.jpg", reason: "Stomach infection" }),
      med("md_3", "stu_1", "cls_10B", { status: "Approved", decidedBy: "stf_1", decidedAt: "2026-11-10T05:00:00.000Z", decisionNote: "Get well soon", from: "2026-11-03", to: "2026-11-04", days: 2, excusedMarks: 6 }),
      med("md_c", "stu_2", "cls_10B", { decisionNote: "Please send the certificate", appliedOn: "2026-11-15" }),
      med("md_9", "stu_9", "cls_9A", { appliedOn: "2026-11-22" }),
      med("md_x", "stu_x", "cls_7C"),
    ],
    att_slip_state: [{ id: "md_c", status: "Clarify", teacherId: "stf_1" }],
  };
};
const slips = () => within(screen.getByRole("list", { name: "Medical slips" })).getAllByRole("article").map((a) => a.getAttribute("aria-label"));

describe("Medical slips", () => {
  it("queues the medical requests of the teacher's classes and shows the slip file", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<MedicalSlipsView />);
    expect(screen.getByText("3 waiting for your decision")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["To review3", "Clarification asked1", "Decided1"]);
    expect(slips()).toEqual(["Medical slip of Bina Rao", "Medical slip of Aarav Mehta", "Medical slip of Nine A"]);
    const aarav = screen.getByRole("article", { name: "Medical slip of Aarav Mehta" });
    expect(aarav).toHaveTextContent("Class 10-B · sent 21 Nov");
    expect(aarav).toHaveTextContent("Viral fever18 – 20 Nov· 3 days");
    expect(aarav).toHaveTextContent("View slipcert.pdf");
    expect(aarav).toHaveTextContent("From Mr Mehta (Father)");
    expect(within(screen.getByRole("article", { name: "Medical slip of Nine A" })).queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Medical slip of Nine A" })).toHaveTextContent("Only the class teacher can decide this slip.");

    await user.click(within(aarav).getByRole("button", { name: "View slip of Aarav Mehta" }));
    expect(within(dialog("Medical slip")).getByTitle("Medical slip: cert.pdf")).toHaveAttribute("src", "https://files.test/cert.pdf");
    expect(within(dialog("Medical slip")).getByRole("link", { name: /Open in a new tab/ })).toHaveAttribute("href", "https://files.test/cert.pdf");
    await user.click(within(dialog("Medical slip")).getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "View slip of Bina Rao" }));
    expect(dialog("Medical slip")).toHaveTextContent("carries only the file name “scan.jpg”");
    await user.click(within(dialog("Medical slip")).getByRole("button", { name: "Close" }));

    await user.click(screen.getByRole("tab", { name: /Clarification asked/ }));
    expect(screen.getByRole("article", { name: "Medical slip of Bina Rao" })).toHaveTextContent("Your question: Please send the certificate");
    await user.click(screen.getByRole("tab", { name: /Decided/ }));
    expect(screen.getByRole("article", { name: "Medical slip of Aarav Mehta" })).toHaveTextContent("Decision note: Get well soon");
    expect(screen.getByRole("article", { name: "Medical slip of Aarav Mehta" })).toHaveTextContent("6 absence entries marked Excused");
    expect(screen.getByText(/changes the student’s Absent marks on the leave’s dates to Excused/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Class 9-A" }));
    expect(slips()).toEqual(["Medical slip of Nine A"]);
    expect(writes).toHaveLength(0);
  });

  it("approves, rejects with a reason and asks to clarify, writing only the decision fields", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<MedicalSlipsView />);
    await user.click(screen.getByRole("button", { name: "Approve slip of Aarav Mehta" }));
    await user.type(field("Note to the parent", dialog("Approve medical leave")), "Get well");
    await user.click(within(dialog("Approve medical leave")).getByRole("button", { name: "Approve" }));
    expect(getRow("student_leaves", "md_1")).toMatchObject({ status: "Approved", decisionNote: "Get well", decidedBy: "stf_1", reason: "Viral fever", parentUid: "uid_parent" });
    expect(Object.keys(writesTo("student_leaves")[0]!.data!).sort()).toEqual(["decidedAt", "decidedBy", "decisionNote", "status", "updatedAt", "updatedBy"]);
    expect(screen.getByText("Medical leave approved. Absences on these dates will show as Excused.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reject slip of Bina Rao" }));
    const r = dialog("Reject medical slip");
    await user.click(within(r).getByRole("button", { name: "Reject slip" }));
    expect(r).toHaveTextContent("Give the reason for rejecting");
    await user.type(field("Reason for rejecting", r), "The dates do not match");
    await user.click(within(r).getByRole("button", { name: "Reject slip" }));
    expect(getRow("student_leaves", "md_2")).toMatchObject({ status: "Rejected", decisionNote: "The dates do not match", decidedBy: "stf_1" });
    expect(writesTo("att_slip_state")).toHaveLength(0);
  });

  it("asks the parent to clarify (Pending + note + the private flag) and decides a clarified slip", async () => {
    signInTeacher(); seed(world());
    const { user } = renderUI(<MedicalSlipsView />);
    await user.click(screen.getByRole("button", { name: "Ask to clarify slip of Aarav Mehta" }));
    const c = dialog("Ask the parent to clarify");
    await user.type(field("What should the parent clarify?", c), "Please upload the certificate");
    await user.click(within(c).getByRole("button", { name: "Send question" }));
    expect(getRow("student_leaves", "md_1")).toMatchObject({ status: "Pending", decisionNote: "Please upload the certificate" });
    expect(writesTo("student_leaves")[0]!.data).not.toHaveProperty("decidedBy");
    expect(getRow("att_slip_state", "md_1")).toMatchObject({ status: "Clarify", teacherId: "stf_1" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["To review2", "Clarification asked2", "Decided1"]);

    await user.click(screen.getByRole("tab", { name: /Clarification asked/ }));
    await user.click(screen.getByRole("button", { name: "Approve slip of Bina Rao" }));
    await user.click(within(dialog("Approve medical leave")).getByRole("button", { name: "Approve" }));
    expect(getRow("student_leaves", "md_c")).toMatchObject({ status: "Approved", decisionNote: "" });
    expect(getRow("att_slip_state", "md_c")).toMatchObject({ status: "Approved", teacherId: "stf_1" });
  });

  it("opens one student's slips with their totals from the URL", () => {
    signInTeacher(); seed(world());
    setUrl("/me/medical-slips?classId=cls_10B&studentId=stu_1");
    renderUI(<MedicalSlipsPage />);
    expect(screen.getByRole("group", { name: "Medical leave days" })).toHaveTextContent("5Total taken · days3Pending · days2Verified · days");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["To review1", "Clarification asked0", "Decided1"]);
  });

  it("tells a non-teaching account the page is for teachers", () => {
    authState.user = { ...authState.user!, role: "staff", staffId: "stf_7" };
    renderUI(<MedicalSlipsView />);
    expect(screen.getByText("Only teachers review medical slips")).toBeInTheDocument();
  });
});
