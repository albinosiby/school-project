import { describe, expect, it } from "vitest";
import { cardSvg, copyText, facultyCard, facultyToken, fileBase, safePhoto, schoolLineOf } from "./logic";

const school = { id: "school", name: "St. Mary's School", board: "CBSE", affiliation: "#134563", city: "Chemperi", academicYear: "2026-27", logoUrl: "https://x/logo.png" };

describe("faculty ID", () => {
  it("builds the school line and the card token like the app", () => {
    expect(schoolLineOf(school)).toBe("CBSE • Affiliation 134563 • Chemperi");
    expect(schoolLineOf({ id: "school", academicYear: "2026-27", term: "Term 2" })).toBe("AY 2026-27 • Term 2");
    expect(schoolLineOf(undefined)).toBe("");
    expect(facultyToken("EMP-12", "stf_abc123xyz")).toBe("FAC-EMP-12-123XYZ");
    expect(facultyToken("", "stf_1")).toBe("");
    expect(safePhoto("data:image/jpeg;base64,AAA")).toBe("data:image/jpeg;base64,AAA");
    expect(safePhoto("javascript:alert(1)")).toBe("");
    expect(safePhoto("http://insecure/x.png")).toBe("");
  });

  it("joins the staff record, the HR card and the school, preferring the office's record", () => {
    const card = facultyCard({
      staffId: "stf_1", school,
      record: { id: "stf_1", name: "Anita Rao", empId: "EMP-12", designation: "PGT", subjectNames: ["Mathematics", "Physics"], phone: "98450 00000", department: "Science", status: "Active" },
      self: { department: "Science & Maths", bloodGroup: "B+", joined: "2019-06-01" },
      classes: [{ id: "cls_10B", grade: "10", section: "B", classTeacherId: "stf_1" }, { id: "cls_9A", grade: "9", section: "A", classTeacherId: "stf_2" }],
      photo: "data:image/jpeg;base64,AAA",
    });
    expect(card).toEqual({
      school: "St. Mary's School", schoolLine: "CBSE • Affiliation 134563 • Chemperi", logo: "https://x/logo.png", name: "Anita Rao", designation: "PGT",
      subjects: "Mathematics, Physics", classTeacher: "Class Teacher, 10–B", empId: "EMP-12", token: "FAC-EMP-12-STF1", department: "Science & Maths", bloodGroup: "B+",
      mobile: "98450 00000", validThrough: "AY 2026-27", status: "Active", photo: "data:image/jpeg;base64,AAA", joined: "2019-06-01",
    });
    expect(copyText(card)).toBe("Anita Rao • EMP-12 • PGT • St. Mary's School");
    expect(fileBase(card)).toBe("faculty-id-EMP-12");
    const bare = facultyCard({ staffId: "stf_9", fallbackName: "Ravi", fallbackDesignation: "" });
    expect(bare).toMatchObject({ name: "Ravi", designation: "Faculty", empId: "", token: "", status: "Active", classTeacher: "", photo: "" });
    expect(fileBase(bare)).toBe("faculty-id-Ravi");
  });

  it("draws a standalone SVG card with escaped text and a QR of the employee ID", () => {
    const card = facultyCard({ staffId: "stf_1", school: { id: "school", name: "A & B <School>" }, record: { name: "Anita", empId: "EMP-12" }, photo: "data:image/jpeg;base64,AAA" });
    const svg = cardSvg(card);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("A &amp; B &lt;SCHOOL&gt;");
    expect(svg).toContain("EMP-12");
    expect(svg).toContain('href="data:image/jpeg;base64,AAA"');
    expect(svg).toMatch(/<path d="M[\d.]+ [\d.]+h/); // the QR modules
    expect(svg).not.toContain("https://"); // no remote images, so the PNG export is never blocked
    expect(cardSvg({ ...card, empId: "", photo: "" })).toContain("Employee ID not assigned yet");
  });
});
