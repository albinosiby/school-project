// Seed data shared by the lesson plan component tests (Mon 23 Nov 2026, 12:00).
import { authState } from "@/test/render";

export const teacher = () => { authState.user = { id: "uid_t", email: "t@s.in", organizationName: "", schoolId: "sch_test", role: "teacher", staffId: "stf_1", staffRole: "teacher", name: "Anita" }; };

const sess = (id: string, extra: Record<string, unknown> = {}) => ({ id, date: "", slot: "", focus: "", activities: [], homework: "", status: "planned", note: "", taughtAt: "", ...extra });
const review = (extra: Record<string, unknown> = {}) => ({ state: "none", note: "", by: "", at: "", submittedAt: "", ...extra });
export const plan = (id: string, extra: Record<string, unknown> = {}) => ({
  id, teacherId: "stf_1", code: "", cls: "10-B", classId: "cls_10B", subject: "Mathematics", title: `Plan ${id}`, chapter: "", summary: "", outcomes: [],
  sessions: [], attachments: [], draft: false, review: review(), copiedFrom: "", stage: "active", sessionCount: 0, taughtCount: 0, ord: 1,
  updatedAt: "2026-11-20T08:00:00.000Z", updatedBy: "uid_t", ...extra,
});

export const plans = {
  a: plan("ls_a", {
    code: "LP-M10B-01", title: "Quadratic Equations", chapter: "NCERT Ch 4", summary: "Roots by factorisation and the formula.", outcomes: ["Solve by factorising", "Use the formula"], ord: 30,
    sessions: [
      sess("s1", { date: "2026-11-18", slot: "P3", focus: "Standard form", status: "taught", taughtAt: "2026-11-18T05:00:00.000Z", note: "Went well" }),
      sess("s2", { date: "2026-11-23", slot: "P1", focus: "Factorisation", activities: [{ title: "Warm-up quiz", mins: 10 }, { title: "Examples", mins: 25 }], homework: "Ex 4.2 Q1-5" }),
      sess("s3", { date: "2026-11-25", slot: "P3", focus: "Quadratic formula" }),
    ],
    attachments: [{ name: "roots.pdf", size: "", kind: "file", url: "https://files.test/lp/roots.pdf", path: "schools/sch_test/lesson-plans/uid_t/mat_1", contentType: "application/pdf", bytes: 4096 }],
  }),
  b: plan("ls_b", { cls: "9-A", classId: "cls_9A", subject: "Science", title: "Cells", draft: true, ord: 20, sessions: [sess("s1")] }),
  c: plan("ls_c", { title: "Polynomials", ord: 10, sessions: [sess("s1", { focus: "Zeroes" })], review: review({ state: "changes", note: "Add an activity for weak learners", by: "Mrs Rao (HOD)", at: "2026-11-22T08:00:00.000Z", submittedAt: "2026-11-21T08:00:00.000Z" }) }),
  d: plan("ls_d", { title: "Triangles", ord: 5, sessions: [sess("s1", { status: "taught", date: "2026-11-02" }), sess("s2", { status: "skipped" })], review: review({ state: "approved", note: "Nice plan", by: "Principal" }) }),
  other: plan("ls_x", { teacherId: "stf_2", title: "Someone else's plan" }),
};

export const base = {
  staff: [{ id: "stf_1", name: "Anita" }],
  classes: [{ id: "cls_10B", grade: "10", section: "B" }, { id: "cls_10A", grade: "10", section: "A" }, { id: "cls_9A", grade: "9", section: "A" }],
  students: [{ id: "stu_1", name: "Aarav", classId: "cls_10A", roll: 1 }, { id: "stu_2", name: "Bina", classId: "cls_10A", roll: 2 }],
  assignments: [
    { id: "asg_1", classId: "cls_10B", subject: "Mathematics", teacherId: "stf_1" }, { id: "asg_2", classId: "cls_10A", subject: "Mathematics", teacherId: "stf_1" },
    { id: "asg_3", classId: "cls_9A", subject: "Science", teacherId: "stf_1" },
  ],
  ops_periods: [
    { id: "per_10B_Mon_1", classId: "cls_10B", grade: "10", section: "B", day: "Mon", period: 1, subject: "Mathematics", teacher: "Anita", teacherId: "stf_1", room: "" },
    { id: "per_10B_Wed_3", classId: "cls_10B", grade: "10", section: "B", day: "Wed", period: 3, subject: "Mathematics", teacher: "Anita", teacherId: "stf_1", room: "" },
    { id: "per_10A_Tue_2", classId: "cls_10A", grade: "10", section: "A", day: "Tue", period: 2, subject: "Mathematics", teacher: "Anita", teacherId: "stf_1", room: "" },
  ],
  school: [{ id: "mobile", schedule: [
    { label: "Period 1", start: "08:30", end: "09:15" }, { label: "Period 2", start: "09:15", end: "10:00" }, { label: "Recess", start: "10:00", end: "10:15", isBreak: true },
    { label: "Period 3", start: "10:15", end: "11:00" }, { label: "Period 4", start: "11:00", end: "11:45" }, { label: "Period 5", start: "12:30", end: "13:15" },
  ] }],
  ls_plans: Object.values(plans),
};
