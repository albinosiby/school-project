import { describe, expect, it } from "vitest";
import {
  addSessions, addSessionsMessage, bellSlotsOf, blankSession, canSubmit, copiedPlan, divisionOf, fileRefJson, fmtTime, inTab, isActive, isCompleted, logPeriodPatch,
  markMessage, markSession, metaDocId, metaOf, newPlanBody, nextSession, ownPlans, periodPassed, periodsSummary, planCode, planJson, planOf, plannedCount, progressOf,
  redate, savedPlan, sentForReview, sessionDay, shortDate, slotLabel, slotsFor, submissionPatch, suggestSessionDates, syllabusOf, syllabusTotals, tabPlans, taughtCount,
  todaySessions, validatePlan, type Plan, type Session,
} from "./logic";
import { plans } from "./fixtures";

const A = () => planOf(plans.a);
const today = "2026-11-23"; // a Monday
const s = (id: string, extra: Partial<Session> = {}): Session => ({ ...blankSession(id), ...extra });

describe("reading ls_plans (LessonPlan.fromJson)", () => {
  it("reads a plan, filling defaults and a size label from bytes", () => {
    const p = A();
    expect(p).toMatchObject({ id: "ls_a", code: "LP-M10B-01", cls: "10-B", classId: "cls_10B", chapter: "NCERT Ch 4", draft: false, ord: 30 });
    expect(p.sessions[1]).toEqual({ id: "s2", date: "2026-11-23", slot: "P1", focus: "Factorisation", activities: [{ title: "Warm-up quiz", mins: 10 }, { title: "Examples", mins: 25 }], homework: "Ex 4.2 Q1-5", status: "planned", note: "", taughtAt: "" });
    expect(p.attachments[0]!.size).toBe("4 KB");
    expect(planOf({ id: "x", review: "bad", sessions: [{ status: "weird", activities: [{ title: "t" }] }] })).toMatchObject({
      review: { state: "none", note: "", by: "", at: "", submittedAt: "" }, sessions: [{ id: "", status: "planned", activities: [{ title: "t", mins: 10 }] }],
    });
  });

  it("reads plans saved before sessions existed: one session per milestone, objectives become outcomes, ncert is the chapter", () => {
    const p = planOf({ id: "old", title: "Light", date: "2026-11-01", ncert: "Ch 10", milestones: [{ title: "Reflection", done: true }, { title: "Refraction" }],
      activities: [{ title: "Demo", mins: 15 }], objectives: [{ title: "Explain reflection" }], outcome: "Draw ray diagrams" });
    expect(p.chapter).toBe("Ch 10");
    expect(p.outcomes).toEqual(["Explain reflection", "Draw ray diagrams"]);
    expect(p.sessions.map((x) => [x.id, x.date, x.focus, x.status, x.activities.length])).toEqual([["s1", "2026-11-01", "Reflection", "taught", 1], ["s2", "", "Refraction", "planned", 0]]);
    expect(planOf({ id: "o2", title: "Only", activities: [] }).sessions.map((x) => x.focus)).toEqual(["Only"]);
  });

  it("keeps only the teacher's own plans, newest first", () => {
    expect(ownPlans(Object.values(plans), "stf_1").map((p) => p.id)).toEqual(["ls_a", "ls_b", "ls_c", "ls_d"]);
  });
});

describe("writing ls_plans (LessonPlan.toJson)", () => {
  it("writes every field plus the dashboard summary, without the id", () => {
    const json = planJson(A());
    expect(Object.keys(json)).toEqual(["code", "cls", "classId", "subject", "title", "chapter", "summary", "outcomes", "sessions", "attachments", "draft", "review", "copiedFrom", "stage", "sessionCount", "taughtCount"]);
    expect(json).toMatchObject({ stage: "active", sessionCount: 3, taughtCount: 1 });
    expect(json.attachments[0]).toEqual({ name: "roots.pdf", size: "4 KB", kind: "file", url: "https://files.test/lp/roots.pdf", path: "schools/sch_test/lesson-plans/uid_t/mat_1", contentType: "application/pdf", bytes: 4096 });
    expect(planJson(planOf(plans.b)).stage).toBe("draft");
    expect(planJson(planOf(plans.d))).toMatchObject({ stage: "completed", sessionCount: 1, taughtCount: 1 });
  });

  it("FileRef.toJson keeps name and size and drops empty optional fields", () => {
    expect(fileRefJson({ name: "a.pdf", size: "", kind: "file", url: "", contentType: "application/pdf", bytes: 0 })).toEqual({ name: "a.pdf", size: "", kind: "file", contentType: "application/pdf" });
  });

  it("a new plan carries ord in microseconds and the teacher", () => {
    expect(newPlanBody(A(), "stf_1", 1000)).toMatchObject({ ord: 1_000_000, teacherId: "stf_1", title: "Quadratic Equations" });
  });
});

describe("figures, tabs and today", () => {
  it("counts taught sessions against the ones that still count (skipped do not)", () => {
    const d = planOf(plans.d);
    expect([taughtCount(d), plannedCount(d), progressOf(d), isCompleted(d), isActive(d)]).toEqual([1, 1, 1, true, false]);
    const a = A();
    expect([taughtCount(a), plannedCount(a), isCompleted(a), isActive(a)]).toEqual([1, 3, false, true]);
    expect(isCompleted({ ...d, draft: true })).toBe(false);
    expect(progressOf({ sessions: [] })).toBe(0);
  });

  it("files plans into tabs; In review is sent or sent back", () => {
    const all = ownPlans(Object.values(plans), "stf_1");
    const ids = (t: "active" | "drafts" | "review" | "completed") => all.filter((p) => inTab(p, t)).map((p) => p.id);
    expect(ids("active")).toEqual(["ls_a", "ls_c"]);
    expect(ids("drafts")).toEqual(["ls_b"]);
    expect(ids("review")).toEqual(["ls_c"]);
    expect(ids("completed")).toEqual(["ls_d"]);
  });

  it("sorts a tab by the next session's date (undated first, nothing left last)", () => {
    const later = { ...A(), id: "later", sessions: [s("x", { date: "2026-12-01" })] };
    const done = { ...A(), id: "done", sessions: [s("y", { status: "taught" }), s("z", { status: "skipped" })], draft: false };
    expect(tabPlans([later, A(), planOf(plans.c)], "active", today).map((p) => p.id)).toEqual(["ls_c", "ls_a", "later"]);
    expect(tabPlans([done, A()], "completed", today).map((p) => p.id)).toEqual(["done"]);
  });

  it("the next session: today or later first, then undated, then any open one", () => {
    expect(nextSession(A(), today)?.id).toBe("s2");
    expect(nextSession(A(), "2026-11-24")?.id).toBe("s3");
    expect(nextSession({ sessions: [s("a", { date: "2026-11-01" }), s("b")] }, today)?.id).toBe("b");
    expect(nextSession({ sessions: [s("a", { date: "2026-11-01" })] }, today)?.id).toBe("a");
    expect(nextSession({ sessions: [s("a", { status: "taught" })] }, today)).toBeUndefined();
  });

  it("today's sessions come from published plans, in period order", () => {
    const b = { ...planOf(plans.b), sessions: [s("x", { date: today, slot: "P1" })] };
    const c = { ...planOf(plans.c), sessions: [s("y", { date: today, slot: "P4" }), s("z", { date: today, slot: "" })] };
    expect(todaySessions([c, A(), b], today).map((t) => `${t.plan.id}/${t.session.id}`)).toEqual(["ls_a/s2", "ls_c/y", "ls_c/z"]);
  });

  it("plan codes number the subject's plans", () => {
    expect(planCode([A(), planOf(plans.c)], { subject: "Mathematics", cls: "10-B" })).toBe("LP-M10B-03");
    expect(planCode([], { subject: "", cls: "11-Science-A" })).toBe("LP-X11ScienceA-01");
  });
});

describe("sessions and review", () => {
  it("marks taught with a note and a time, skipped / reopened without one", () => {
    const now = "2026-11-23T06:00:00.000Z";
    const t = markSession(A(), "s2", "taught", "Good pace", now);
    expect(t.sessions[1]).toMatchObject({ status: "taught", note: "Good pace", taughtAt: now });
    expect(markMessage(t, "taught")).toBe("Marked as taught");
    const reopened = markSession(A(), "s1", "planned", undefined, now);
    expect(reopened.sessions[0]).toMatchObject({ status: "planned", note: "Went well", taughtAt: "" });
    expect(markMessage(reopened, "planned")).toBe("Session reopened");
    expect(markMessage(A(), "skipped")).toBe("Session skipped");
    const all = markSession(markSession(A(), "s2", "taught", "", now), "s3", "taught", "", now);
    expect(markMessage(all, "taught")).toBe("All sessions taught — plan completed");
  });

  it("sends for review: published, a fresh submitted review", () => {
    const c = planOf(plans.c);
    expect(canSubmit(c)).toBe(true);
    expect(canSubmit(A())).toBe(true);
    expect(canSubmit(planOf(plans.b))).toBe(false);
    expect(canSubmit(planOf(plans.d))).toBe(false);
    expect(sentForReview({ ...c, draft: true }, "2026-11-23T06:00:00.000Z")).toMatchObject({ draft: false, review: { state: "submitted", note: "", by: "", at: "", submittedAt: "2026-11-23T06:00:00.000Z" } });
  });
});

describe("bells, slots and dates", () => {
  const bells = bellSlotsOf([
    { label: "Period 1", from: "08:30", to: "09:15" }, { label: "Recess", from: "09:15", to: "09:30", break: true }, { label: "Period 2", from: "09:30", to: "10:15" },
    { label: "Bad", from: "9", to: "10" }, { label: "Zero", from: "12:00", to: "12:30", gap: true },
  ]);
  it("numbers teaching bells P1… and rests BREAK1…, dropping rows without valid times", () => {
    expect(bells.map((b) => b.id)).toEqual(["P1", "BREAK1", "P2", "BREAK2"]);
    expect(slotLabel("P2", bells)).toBe("Period 2 · 09:30 AM");
    expect(slotLabel("P7", bells)).toBe("Period 7");
    expect(slotLabel("", bells)).toBe("");
    expect(fmtTime("13:05")).toBe("01:05 PM");
    expect(fmtTime("00:10")).toBe("12:10 AM");
  });

  it("a period of today that has started has passed", () => {
    const now = new Date(2026, 10, 23, 9, 0);
    expect(periodPassed(today, "P1", bells, now)).toBe(true);
    expect(periodPassed(today, "P2", bells, now)).toBe(false);
    expect(periodPassed("2026-11-24", "P1", bells, now)).toBe(false);
  });

  it("labels session days", () => {
    expect([sessionDay("", today), sessionDay(today, today), sessionDay("2026-11-24", today), sessionDay("2026-11-22", today), sessionDay("2026-11-25", today)])
      .toEqual(["No date", "Today", "Tomorrow", "Yesterday", "Wed 25 Nov"]);
    expect(shortDate("2026-12-04T17:00:00")).toBe("Dec 4");
    expect(shortDate(undefined)).toBe("");
  });

  it("reads the teacher's periods of a class and subject", () => {
    const rows = [
      { classId: "cls_10B", day: "Mon", period: 1, subject: "Mathematics" }, { grade: "10", section: "B", day: "Wed", period: 3, subject: "mathematics" },
      { classId: "cls_10B", day: "Tue", period: 2, subject: "Science" }, { classId: "cls_9A", day: "Mon", period: 2, subject: "Mathematics" },
    ];
    const slots = slotsFor(rows, "cls_10B", "Mathematics");
    expect(slots).toEqual([{ day: 1, slot: "P1" }, { day: 3, slot: "P3" }]);
    expect(periodsSummary(slots)).toBe("Mon P1 · Wed P3");
  });

  it("suggests dates from the timetable, skipping taken and passed periods", () => {
    const periods = [{ day: 3, slot: "P3" }, { day: 1, slot: "P1" }, { day: 1, slot: "P4" }];
    expect(suggestSessionDates({ periods, from: today, count: 4 })).toEqual([
      { date: "2026-11-23", slot: "P1" }, { date: "2026-11-23", slot: "P4" }, { date: "2026-11-25", slot: "P3" }, { date: "2026-11-30", slot: "P1" },
    ]);
    expect(suggestSessionDates({ periods, from: today, count: 2, taken: new Set(["2026-11-23|P4"]), skip: (d, sl) => d === today && sl === "P1" }))
      .toEqual([{ date: "2026-11-25", slot: "P3" }, { date: "2026-11-30", slot: "P1" }]);
    expect(suggestSessionDates({ periods: [], from: today, count: 2 })).toEqual([]);
    expect(suggestSessionDates({ periods, from: "", count: 2 })).toEqual([]);
  });

  it("adds sessions after the last dated one with free ids, and says when dates ran out", () => {
    const periods = [{ day: 1, slot: "P1" }, { day: 3, slot: "P3" }];
    const r = addSessions([s("s1", { date: "2026-11-25", slot: "P3" }), s("s3")], 2, { periods, today });
    expect(r.sessions.slice(2).map((x) => [x.id, x.date, x.slot])).toEqual([["s4", "2026-11-30", "P1"], ["s5", "2026-12-02", "P3"]]);
    expect(r.dated).toBe(2);
    const none = addSessions([], 1, { periods: [], today });
    expect(none.sessions).toEqual([blankSession("s1")]);
    expect(addSessionsMessage(1, 0, "Mathematics", "10-B")).toBe("No Mathematics periods for 10-B in your timetable — pick dates yourself.");
    expect(addSessionsMessage(5, 2, "Mathematics", "10-B")).toBe("Only 2 timetable periods found; date the rest yourself.");
    expect(addSessionsMessage(2, 2, "Mathematics", "10-B")).toBe("");
  });

  it("re-dates the sessions not taught yet from today", () => {
    const periods = [{ day: 1, slot: "P1" }, { day: 3, slot: "P3" }];
    const out = redate([s("a", { status: "taught", date: "2026-11-01", slot: "P1" }), s("b"), s("c", { date: "2027-01-01" })], { periods, today })!;
    expect(out.map((x) => [x.id, x.date, x.slot])).toEqual([["a", "2026-11-01", "P1"], ["b", "2026-11-23", "P1"], ["c", "2026-11-25", "P3"]]);
    expect(redate([s("b")], { periods: [], today })).toBeNull();
  });
});

describe("saving and copying", () => {
  const form = { classId: "cls_10B", subject: "Mathematics", title: "  Circles ", chapter: " Ch 10 ", summary: "", outcomes: ["One"], sessions: [s("s1")], attachments: [] };
  it("validates class & subject, a title and (unless a draft) a session", () => {
    expect(validatePlan(form, false)).toEqual({});
    expect(validatePlan({ ...form, classId: "", title: "ab", sessions: [] }, false)).toEqual({ classId: "Choose the class and subject", title: "Enter a title (min 3 characters)", sessions: "Add at least one session" });
    expect(validatePlan({ ...form, sessions: [] }, true)).toEqual({});
  });

  it("an edit resets an approved / sent review but keeps the changes-asked note", () => {
    const approved = planOf(plans.d), changes = planOf(plans.c);
    expect(savedPlan(form, { existing: approved, draft: false, clsLabel: "10-B" }).review.state).toBe("none");
    expect(savedPlan(form, { existing: changes, draft: false, clsLabel: "10-B" }).review).toEqual(changes.review);
    const fresh = savedPlan(form, { draft: true, clsLabel: "10-B" });
    expect(fresh).toMatchObject({ id: "", cls: "10-B", classId: "cls_10B", title: "Circles", chapter: "Ch 10", draft: true, review: { state: "none" } });
  });

  it("copies to another section as a draft with fresh sessions", () => {
    const c: Plan = copiedPlan(A(), { cls: "10-A", classId: "cls_10A" }, [{ date: "2026-11-24", slot: "P2" }]);
    expect(c).toMatchObject({ id: "", cls: "10-A", classId: "cls_10A", draft: true, copiedFrom: "ls_a", review: { state: "none" } });
    expect(c.sessions.map((x) => [x.id, x.date, x.slot, x.status, x.note, x.focus])).toEqual([
      ["s1", "2026-11-24", "P2", "planned", "", "Standard form"], ["s2", "", "", "planned", "", "Factorisation"], ["s3", "", "", "planned", "", "Quadratic formula"],
    ]);
    expect(c.sessions[1]!.activities).toHaveLength(2);
  });
});

describe("syllabus progress log", () => {
  const docs = [
    { id: "syl_1", teacherId: "stf_1", cls: "10-B", subject: "Mathematics", hours: 10, labs: 2, lag: 0, note: "", ord: 1, topics: [{ name: "Quadratics", done: 4, total: 4 }, { name: "AP", done: 1, total: 6 }] },
    { id: "syl_2", teacherId: "stf_1", cls: "9-A", subject: "Science", hours: 3, labs: 1, lag: 2, remedial: "Remedial: 2 hrs", ord: 2, topics: [{ name: "Cells", done: 0, total: 10 }] },
    { id: "syl_x", teacherId: "stf_2", cls: "8-A", subject: "Art", topics: [] },
  ];
  it("reads divisions (newest first) and the teacher's meta row", () => {
    const log = syllabusOf(docs, [{ id: metaDocId("stf_1"), teacherId: "stf_1", status: "submitted", target: 0, due: "2026-12-04T17:00:00" }], "stf_1");
    expect(log.divisions.map((d) => d.id)).toEqual(["syl_2", "syl_1"]);
    expect(log.meta).toEqual({ status: "submitted", target: 80, due: "2026-12-04T17:00:00", submittedAt: undefined });
    expect(log.metaExists).toBe(true);
    expect(syllabusOf(docs, [], "stf_1").meta).toEqual({ status: "draft", target: 80, due: undefined, submittedAt: undefined });
    expect(metaOf({ target: 90 }).target).toBe(90);
  });

  it("totals the topics and compares with the target", () => {
    const divisions = docs.slice(0, 2).map(divisionOf);
    expect(syllabusTotals(divisions, { status: "draft", target: 80 })).toEqual({ done: 5, total: 20, pct: 25, diff: -55, hours: 13, labs: 3 });
    expect(syllabusTotals([], { status: "draft", target: 80 }).pct).toBe(0);
  });

  it("logs one period on an unfinished topic (and an hour), never on a complete one", () => {
    const d = divisionOf(docs[0]!);
    expect(logPeriodPatch(d, 1)).toEqual({ topics: [{ name: "Quadratics", done: 4, total: 4 }, { name: "AP", done: 2, total: 6 }], hours: 11 });
    expect(logPeriodPatch(d, 0)).toBeNull();
    expect(logPeriodPatch(d, 9)).toBeNull();
  });

  it("submits with a time and withdraws with a null one", () => {
    expect(submissionPatch(true, "2026-11-23T06:00:00.000Z")).toEqual({ status: "submitted", submittedAt: "2026-11-23T06:00:00.000Z" });
    expect(submissionPatch(false)).toEqual({ status: "draft", submittedAt: null });
  });
});
