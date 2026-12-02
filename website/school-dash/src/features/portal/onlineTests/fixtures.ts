// Seed data shared by the online-tests component tests (Mon 23 Nov 2026).
import { authState } from "@/test/render";

export const teacher = () => { authState.user = { id: "uid_t", email: "t@s.in", organizationName: "", schoolId: "sch_test", role: "teacher", staffId: "stf_1", staffRole: "teacher", name: "Anita" }; };

const students = [
  { id: "stu_1", name: "Aarav Mehta", classId: "cls_10B", roll: 1 },
  { id: "stu_2", name: "Bina Rao", classId: "cls_10B", roll: 2 },
  { id: "stu_3", name: "Chen Li", classId: "cls_10B", roll: 3 },
  { id: "stu_9", name: "Dev Nair", classId: "cls_9A", roll: 1 },
];

export const mcq = (id: string, extra: Record<string, unknown> = {}) => ({ id, section: "A", type: "MCQ", prompt: `Prompt ${id}`, marks: 1, options: ["1", "1/2", "0", "2"], correct: 1, ...extra });

/** a `ts_tests` doc as the app writes it (no `id` field: the doc id) */
export const test = (id: string, extra: Record<string, unknown> = {}) => ({
  id, code: `TEST-MATH10B-${id}`, title: `Test ${id}`, cls: "10-B", subject: "Mathematics", type: "Unit Test", status: "upcoming", date: "2026-11-24", time: "09:30",
  duration: 45, students: 42, cutoff: 50, proctor: true, grace: true, notify: true, nq: 2, results: null,
  questions: [mcq("q1"), mcq("q2", { section: "B", type: "Short Answer", marks: 3, options: [], correct: 0, prompt: "Explain roots" })],
  ord: 1000, teacherId: "stf_1", updatedAt: "2026-11-20T08:00:00.000Z", updatedBy: "uid_t", ...extra,
});

export const base = {
  staff: [{ id: "stf_1", name: "Anita" }], classes: [{ id: "cls_10B", grade: "10", section: "B" }, { id: "cls_9A", grade: "9", section: "A" }], students,
  assignments: [{ id: "asg_1", classId: "cls_10B", subject: "Mathematics", teacherId: "stf_1" }, { id: "asg_2", classId: "cls_9A", subject: "Science", teacherId: "stf_1" }],
  ops_periods: [{ id: "per_10B_Mon_1", classId: "cls_10B", grade: "10", section: "B", day: "Mon", period: 1, subject: "Physics", teacher: "Anita", teacherId: "stf_1", room: "" }],
  ts_tests: [
    test("up", { ord: 5000 }),
    test("live", { status: "live", date: "2026-11-23", time: "10:00", ord: 4000, title: "Quadratics quiz", questions: [mcq("q1"), mcq("q2"), mcq("q3")], nq: 3 }),
    test("done", { status: "completed", date: "2026-11-16", ord: 3000, results: { submitted: 40, avg: 71, high: 3, low: 1 }, title: "Unit Test 3" }),
    test("dr", { status: "draft", ord: 6000, title: "Draft paper", cls: "9-A", subject: "Science", questions: [], nq: 0 }),
    test("other", { teacherId: "stf_2", title: "Not mine" }),
  ],
  // graded answer sheets as functions/onlineTests.js writes them
  ts_test_results: [
    { id: "live_stu_1", teacherId: "stf_1", testId: "live", studentId: "stu_1", name: "Aarav Mehta", roll: 1, answers: { q1: 1, q2: 1, q3: 0 }, manual: {}, marks: { q1: 1, q2: 1, q3: 0 }, score: 2, total: 3, pending: 0, percent: 67, submittedAt: "2026-11-23T10:20:00.000Z" },
    { id: "live_stu_2", teacherId: "stf_1", testId: "live", studentId: "stu_2", name: "Bina Rao", roll: 2, answers: { q1: 1 }, manual: {}, marks: { q1: 1, q2: 0, q3: 0 }, score: 1, total: 3, pending: 0, percent: 33, submittedAt: "2026-11-23T10:25:00.000Z" },
    { id: "live_stu_9", teacherId: "stf_2", testId: "live", studentId: "stu_9", name: "Not mine", score: 3, total: 3 },
    { id: "done_stu_1", teacherId: "stf_1", testId: "done", studentId: "stu_1", name: "Aarav Mehta", roll: 1, answers: { q1: 0, q2: "Two equal roots" }, manual: {}, marks: { q1: 0 }, score: 0, total: 4, pending: 1, percent: 0, submittedAt: "2026-11-16T10:00:00.000Z" },
  ],
};
