import { describe, expect, it } from "vitest";
import type { AcademicHierarchy } from "@/features/settings/academicStructure";
import { assignmentAverage, assignmentId, assignmentMarksError, assignmentSlots, cleanAssignmentMarks } from "./plannedAssignments";

const middle = { id: "pat_middle", name: "Middle", periodLabel: "Term", grades: ["8"], periods: [{ id: "t1", name: "Term 1", exams: [] }, { id: "t2", name: "Term 2", exams: [] }] };
const classes = [{ id: "cls_8A", grade: "8", section: "A", subjects: ["Maths", "English", "Art"] }, { id: "cls_9A", grade: "9", section: "A", subjects: ["Maths"] }];
// grade 8: two assignments a term out of 10; Maths has three out of 20; Art has none. Grade 9 has assignments off.
const plans = [{ id: "plan_8", exams: [], assignments: { enabled: true, scope: "term", count: 2, maxMarks: 10, subjects: { Maths: { enabled: true, count: 3, maxMarks: 20 }, Art: { enabled: false, count: null, maxMarks: null } } } },
  { id: "plan_9", exams: [], assignments: { enabled: false, scope: "term", count: 2, maxMarks: 10, subjects: {} } }];

describe("assignments of the year", () => {
  it("numbers each subject's assignments per term from the grade's plan", () => {
    const slots = assignmentSlots({ hierarchies: [middle as unknown as AcademicHierarchy], classes: classes as never, plans: plans as never, schemes: [], catalog: [] });
    expect(new Set(slots.map((s) => s.classLabel))).toEqual(new Set(["8-A"])); // grade 9 has none
    expect(slots.filter((s) => s.subject === "Maths").map((s) => `${s.periodName} ${s.number}/${s.of} of ${s.maxMarks}`)).toEqual([
      "Term 1 1/3 of 20", "Term 1 2/3 of 20", "Term 1 3/3 of 20", "Term 2 1/3 of 20", "Term 2 2/3 of 20", "Term 2 3/3 of 20"]);
    expect(slots.filter((s) => s.subject === "English")).toHaveLength(4);
    expect(slots.some((s) => s.subject === "Art")).toBe(false);
    expect(slots[0]!.id).toBe(assignmentId("cls_8A", "English", "t1", 1));
    // counted over the year: one run of numbers
    const yearly = assignmentSlots({ hierarchies: [middle as unknown as AcademicHierarchy], classes: classes as never, schemes: [], catalog: [],
      plans: [{ ...plans[0], assignments: { ...plans[0]!.assignments, scope: "year" } }] as never });
    expect(yearly.filter((s) => s.subject === "English").map((s) => s.periodName)).toEqual(["Year", "Year"]);
  });

  it("checks and cleans the marks", () => {
    expect(assignmentMarksError({ s1: "10", s2: "" }, 10)).toBe("");
    expect(assignmentMarksError({ s1: "11" }, 10)).toBe("Marks must be whole numbers from 0 to 10");
    expect(assignmentMarksError({ s1: "4.5" }, 10)).not.toBe("");
    expect(cleanAssignmentMarks({ s1: "8", s2: " ", gone: "3" }, ["s1", "s2"])).toEqual({ s1: 8 });
    expect(assignmentAverage({ maxMarks: 20, marks: { s1: 10, s2: 20 } })).toBe(75);
    expect(assignmentAverage(undefined)).toBeNull();
  });
});
