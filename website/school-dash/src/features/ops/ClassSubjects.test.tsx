import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { getRow, renderUI, rowsOf, screen, seed, within } from "@/test/render";
import type { Cycle, Mark, Paper } from "@/features/exams/types";
import { ClassSubjects } from "./ClassSubjects";
import { subjectAttendance } from "./subjectDetails";
import type { ClassAttendanceRecord, ClassStudent, ClassTeacher } from "./classDetails";
import type { Assignment, ClassRow, Period } from "./logic";

const cls = { id: "cls_8A", grade: "8", section: "A", subjects: ["Maths", "English"] } as ClassRow;
const roster = [{ id: "s1", name: "Asha", grade: "8", section: "A", roll: 1 }, { id: "s2", name: "Bala", grade: "8", section: "A", roll: 2 }] as ClassStudent[];
const staff = [{ id: "t1", name: "Meera Nair" }] as ClassTeacher[];
const teaching = [{ id: "a1", classId: "cls_8A", subject: "Maths", teacherId: "t1" }] as Assignment[];
// Maths: Monday period 1 and Wednesday period 2
const periods = [{ id: "p1", classId: "cls_8A", grade: "8", section: "A", day: "Mon", period: 1, subject: "Maths", teacher: "Meera Nair", teacherId: "t1", room: "" },
  { id: "p2", classId: "cls_8A", grade: "8", section: "A", day: "Wed", period: 2, subject: "Maths", teacher: "Meera Nair", teacherId: "t1", room: "" },
  { id: "p3", classId: "cls_8A", grade: "8", section: "A", day: "Mon", period: 2, subject: "English", teacher: "", room: "" }] as Period[];
// 2026-07-13 is a Monday, 2026-07-15 a Wednesday
const attendance = [{ id: "r1", classId: "cls_8A", date: "2026-07-13", period: 1, total: 2, marks: { s2: "A" }, submitted: true },
  { id: "r2", classId: "cls_8A", date: "2026-07-15", period: 2, total: 2, marks: {}, submitted: true },
  { id: "r3", classId: "cls_8A", date: "2026-07-13", period: 2, total: 2, marks: { s1: "A" }, submitted: true }] as ClassAttendanceRecord[];
const cycles = [{ id: "c1", title: "Term exam", status: "Completed", passRule: "33% aggregate" }, { id: "c2", title: "Unit test", status: "Scheduled", passRule: "33% aggregate" }] as Cycle[];
const papers = [{ id: "pm", cycleId: "c1", grade: "8", subject: "Maths", date: "2026-07-20", theory: 50, internal: 0, classIds: ["cls_8A"], published: ["cls_8A"] },
  { id: "pu", cycleId: "c2", grade: "8", subject: "Maths", date: "2026-08-10", theory: 20, internal: 0, classIds: ["cls_8A"], published: [] }] as unknown as Paper[];
const marks = [{ id: "m1", paperId: "pm", classId: "cls_8A", studentId: "s1", theory: 40, internal: null }, { id: "m2", paperId: "pm", classId: "cls_8A", studentId: "s2", theory: 10, internal: null }] as unknown as Mark[];
const middle = { id: "pat_middle", name: "Middle", periodLabel: "Term", grades: ["8"], periods: [{ id: "t1", name: "Term 1", exams: [] }] };
const base = {
  classes: [cls], set_academic_patterns: [middle],
  set_assessment_plans: [{ id: "plan_8", exams: [], assignments: { enabled: true, scope: "term", count: 2, maxMarks: 20, subjects: {} } }],
  exm_assignments: [{ id: "cls_8A__maths__t1__1", classId: "cls_8A", subject: "Maths", periodId: "t1", number: 1, maxMarks: 20, title: "Fractions", marks: { s1: 15 } }],
};
const ui = () => <ClassSubjects cls={cls} roster={roster} staff={staff} teaching={teaching} periods={periods} attendance={attendance} cycles={cycles} papers={papers} marks={marks} resultsReady />;

describe("subjects of a class", () => {
  it("counts a subject's attendance from the lessons the timetable gives it", () => {
    const maths = subjectAttendance(cls, "Maths", periods, attendance, roster);
    expect(maths).toMatchObject({ lessons: 2, perWeek: 2, percentage: 75 });
    expect(maths.of("s1")).toBe(100);
    expect(maths.of("s2")).toBe(50);
    expect(subjectAttendance(cls, "English", periods, attendance, roster).percentage).toBe(50);
  });

  it("lists the subjects, then shows one subject's staff, attendance, exams, assignments and who remains", async () => {
    seed(base);
    const { user } = renderUI(ui());
    const list = await screen.findByRole("region", { name: "Subjects" });
    const card = within(list).getByRole("button", { name: "Open Maths" });
    expect(card).toHaveTextContent("Meera Nair");
    expect(card).toHaveTextContent("75%"); // attendance
    expect(card).toHaveTextContent("50%"); // exam average of the published paper: (80 + 20) / 2
    expect(card).toHaveTextContent("0 of 2"); // assignments fully marked
    expect(within(list).getByRole("button", { name: "Open English" })).toHaveTextContent("No teacher assigned");

    await user.click(card);
    const details = await screen.findByRole("region", { name: "Maths details" });
    expect(within(details).getByLabelText("Assigned staff")).toHaveTextContent("Meera Nair");
    expect(details).toHaveTextContent("2 lessons a week on the timetable");
    const exams = within(details).getByRole("region", { name: "Exams" });
    expect(within(exams).getByRole("row", { name: /Term exam/ })).toHaveTextContent(/Published.*50%/);
    expect(within(exams).getByRole("row", { name: /Unit test/ })).toHaveTextContent("Not published");
    const work = within(details).getByRole("region", { name: "Assignments" });
    expect(work).toHaveTextContent("Assignment 1 of 2 · Fractions");
    expect(work).toHaveTextContent("1 of 2 marked · average 75%");
    expect(work).toHaveTextContent("Still to be marked: Bala");
    expect(work).toHaveTextContent("Not marked");
    const students = within(details).getByRole("region", { name: "Students in this subject" });
    expect(within(students).getByRole("row", { name: /Asha/ })).toHaveTextContent(/100%.*80%.*75%.*1 remaining/);
    expect(within(students).getByRole("row", { name: /Bala/ })).toHaveTextContent(/50%.*20%.*2 remaining/);

    // mark the second assignment from here
    await user.click(within(work).getByRole("button", { name: "Assignment 2 of 2, Maths, Term 1" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.change(within(sheet).getByLabelText("Marks of Asha"), { target: { value: "18" } });
    fireEvent.change(within(sheet).getByLabelText("Marks of Bala"), { target: { value: "12" } });
    await user.click(within(sheet).getByRole("button", { name: "Save marks" }));
    await vi.waitFor(() => expect(rowsOf("exm_assignments")).toHaveLength(2));
    expect(getRow("exm_assignments", "cls_8A__maths__t1__2")).toMatchObject({ subject: "Maths", number: 2, marks: { s1: 18, s2: 12 } });

    await user.click(within(details).getByRole("button", { name: "All subjects" }));
    expect(await screen.findByRole("button", { name: "Open Maths" })).toHaveTextContent("1 of 2");
  });
});
