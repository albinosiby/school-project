import { beforeEach, describe, expect, it, vi } from "vitest";
import { authState, renderUI, screen, seed, within, writes } from "@/test/render";
import { IdCardView } from "./IdCardView";

const base = () => seed({
  school: [{ id: "school", name: "St. Mary's School", board: "CBSE", affiliation: "134563", city: "Chemperi", academicYear: "2026-27" }],
  staff: [{ id: "stf_1", name: "Anita Rao", empId: "EMP-12", designation: "PGT", subjects: "Mathematics", phone: "98450 00000", department: "Science", status: "Active" }],
  classes: [{ id: "cls_10B", grade: "10", section: "B", classTeacherId: "stf_1" }],
  staff_self: [{ id: "stf_1", bloodGroup: "O+", department: "Science", emergency: { name: "Ravi", mobile: "1" },
    payroll: { account: { bank: "State Bank", ifsc: "SBIN0001234", lastFour: "4321", accountHolder: "Anita Rao" }, payments: [] } }],
  staff_hr_photos: [{ id: "stf_1", image: "data:image/jpeg;base64,AAAA" }],
  staff_hr: [{ id: "stf_1", appPassword: "secret-pass", loginLock: true }],
});

beforeEach(() => {
  authState.user = { id: "uid_t", email: "t@s.in", organizationName: "", schoolId: "sch_test", role: "teacher", staffId: "stf_1", staffRole: "teacher", name: "Anita" };
});

describe("Faculty ID", () => {
  it("shows the card from the staff record, HR card, photo and school, and never bank or login secrets", () => {
    base();
    renderUI(<IdCardView />);
    const card = screen.getByRole("article", { name: "Faculty ID card" });
    expect(card).toHaveTextContent("St. Mary's School");
    expect(card).toHaveTextContent("CBSE • Affiliation 134563 • Chemperi");
    expect(card).toHaveTextContent("FACULTY PASS");
    expect(within(card).getByRole("heading", { name: "Anita Rao" })).toBeInTheDocument();
    expect(card).toHaveTextContent("PGT — Mathematics");
    expect(card).toHaveTextContent("Class Teacher, 10–B");
    expect(card).toHaveTextContent("DepartmentScienceBlood groupO+Mobile98450 00000Valid throughAY 2026-27");
    expect(card).toHaveTextContent("EMP-12");
    expect(card).toHaveTextContent("FAC-EMP-12-STF1");
    expect(within(card).getByRole("img", { name: "Photo of Anita Rao" })).toHaveAttribute("src", "data:image/jpeg;base64,AAAA");
    expect(within(card).getByRole("img", { name: "QR code for employee ID EMP-12" }).innerHTML).toContain("<svg");
    const page = document.body.textContent ?? "";
    for (const secret of ["State Bank", "SBIN0001234", "4321", "secret-pass"]) expect(page).not.toContain(secret);
    expect(writes).toHaveLength(0);
  });

  it("prints and copies the ID line", async () => {
    base();
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const { user } = renderUI(<IdCardView />);
    const writeText = vi.spyOn(navigator.clipboard, "writeText"); // user-event's clipboard stub
    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Copy ID details" }));
    expect(writeText).toHaveBeenCalledWith("Anita Rao • EMP-12 • PGT • St. Mary's School");
    expect(await screen.findByText("ID details copied")).toBeInTheDocument();
  });

  it("explains a missing employee ID and works for non-teaching staff", () => {
    seed({ school: [{ id: "school", name: "S" }], staff: [{ id: "stf_7", name: "Meera", designation: "Accountant" }] });
    authState.user = { ...authState.user!, role: "staff", staffId: "stf_7", staffRole: "accountant" };
    renderUI(<IdCardView />);
    const card = screen.getByRole("article", { name: "Faculty ID card" });
    expect(card).toHaveTextContent("Meera");
    expect(card).toHaveTextContent("The code appears once the office assigns an employee ID");
    expect(within(card).queryByRole("img", { name: /QR code/ })).not.toBeInTheDocument();
  });

  it("tells a login without a staff record what to do", () => {
    seed({ staff: [] });
    renderUI(<IdCardView />);
    expect(screen.getByText("No staff record")).toBeInTheDocument();
  });
});
