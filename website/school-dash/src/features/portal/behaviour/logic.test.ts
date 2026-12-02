import { describe, expect, it } from "vitest";
import {
  DEFAULT_BADGES, agoLabel, badgeCatalogue, badgeDoc, badgesOfKind, conductPulse, emptyBadge, emptyDraft, evidenceError, evidencePath, logDoc, meritsAwarded, meritsOf, rollTag,
  safeFileName, shareLabel, statusFor, timeline, validateBadge, validateLog, withBadge, type BehaviourLog,
} from "./logic";

const now = new Date("2026-11-23T12:00:00.000Z");
const log = (id: string, extra: Partial<BehaviourLog> = {}): BehaviourLog => ({
  id, studentId: "stu_1", classId: "cls_10B", kind: "praise", badge: "Peer Tutoring", context: "Maths", note: "Helped", merits: 5, teacher: "Anita",
  at: "2026-11-22T10:00:00.000Z", status: "Logged", teacherId: "stf_1", ...extra,
});
const students: Record<string, { id: string; name: string; roll: number }> = { stu_1: { id: "stu_1", name: "Aarav Mehta", roll: 2 }, stu_2: { id: "stu_2", name: "Bina Rao", roll: 1 } };
const studentOf = (id: string) => students[id];

describe("badge catalogue", () => {
  it("lists the built-in badges, then the teacher's own; an own row with a built-in id replaces it; other teachers' rows are ignored", () => {
    const own = [
      { id: "bdg_a", name: "Kind Heart", kind: "praise", merits: 2, custom: true, teacherId: "stf_1", ord: -2 },
      { id: "bdg_b", name: "Team Player", kind: "praise", merits: 10, custom: true, teacherId: "stf_1", ord: -1 },
      { id: "b2", name: "Peer Tutor (edited)", kind: "praise", merits: 5, teacherId: "stf_1" },
      { id: "bdg_x", name: "Not mine", kind: "praise", teacherId: "stf_2" },
    ];
    const all = badgeCatalogue(own, "stf_1");
    expect(all).toHaveLength(DEFAULT_BADGES.length + 2);
    expect(all.map((b) => b.name).slice(-3)).toEqual(["Peer Tutor (edited)", "Team Player", "Kind Heart"]);
    expect(all.some((b) => b.name === "Peer Tutoring")).toBe(false);
    expect(badgesOfKind(all, "flag").map((b) => b.name)).toEqual(["Homework Discrepancy", "Late Arrival", "Classroom Disruption"]);
    expect(badgesOfKind(all, "note")).toHaveLength(2);
  });
});

describe("timeline and pulse", () => {
  const logs = [
    log("a"), log("b", { kind: "flag", badge: "Late Arrival", merits: 0, at: "2026-11-21T08:00:00.000Z" }),
    log("c", { studentId: "stu_2", note: "Discussed olympiad", kind: "note", badge: "Parent Conversation", at: "2026-11-01T08:00:00.000Z" }),
    log("d", { classId: "cls_9A" }),
  ];
  it("scopes to a class / student, filters by kind and search, and sorts by time", () => {
    expect(timeline(logs, { classId: "cls_10B" }, studentOf).map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(timeline(logs, { classId: "cls_10B", newest: false }, studentOf).map((l) => l.id)).toEqual(["c", "b", "a"]);
    expect(timeline(logs, { classId: "cls_10B", tab: "flag" }, studentOf).map((l) => l.id)).toEqual(["b"]);
    expect(timeline(logs, { classId: "cls_10B", studentId: "stu_2" }, studentOf).map((l) => l.id)).toEqual(["c"]);
    expect(timeline(logs, { classId: "cls_10B", q: "bina" }, studentOf).map((l) => l.id)).toEqual(["c"]);
    expect(timeline(logs, { classId: "cls_10B", q: "#02" }, studentOf).map((l) => l.id)).toEqual(["a", "b"]);
    expect(timeline(logs, { classId: "cls_10B", q: "olympiad" }, studentOf).map((l) => l.id)).toEqual(["c"]);
  });
  it("counts praise and flags of the last 7 days and the share of non-flag records", () => {
    const p = conductPulse(timeline(logs, { classId: "cls_10B" }, studentOf), now);
    expect(p).toEqual({ all: 3, praise: 1, flags: 1, notes: 1, praiseWeek: 1, flagsWeek: 1, sentiment: 67, merits: 5 });
    expect(conductPulse([], now).sentiment).toBe(100);
    expect(meritsOf(logs, "stu_1")).toBe(10);
  });
  it("formats rolls and times", () => {
    expect(rollTag(3)).toBe("#03");
    expect(rollTag(0)).toBe("Unassigned");
    expect(agoLabel("2026-11-23T11:59:40.000Z", now)).toBe("just now");
    expect(agoLabel("2026-11-23T11:15:00.000Z", now)).toBe("45m ago");
    expect(agoLabel("2026-11-23T07:00:00.000Z", now)).toBe("5h ago");
    expect(agoLabel("2026-11-20T12:00:00.000Z", now)).toBe("3d ago");
    expect(agoLabel("2026-10-02T12:00:00.000Z", now)).toBe("2 Oct");
    expect(agoLabel("", now)).toBe("");
  });
});

describe("the New Log form", () => {
  it("validates like the app, first error first", () => {
    const d = emptyDraft("stu_1");
    expect(validateLog({ ...d, studentId: "" })).toBe("Pick a student");
    expect(validateLog(d)).toBe("Select a badge");
    expect(validateLog({ ...d, badge: "Peer Tutoring" })).toBe("Add an observation note");
    expect(validateLog({ ...d, badge: "Peer Tutoring", note: "x".repeat(501) })).toBe("Note must be 500 characters or fewer");
    expect(validateLog({ ...d, badge: "Peer Tutoring", note: "Good", custom: true, customMerits: "-3" })).toBe("Enter valid merits");
    expect(validateLog({ ...d, badge: "Peer Tutoring", note: "Good" })).toBe("");
    expect(validateLog({ ...d, kind: "flag", badge: "Late Arrival", note: "Late", custom: true, customMerits: "abc" })).toBe(""); // merits only for praise
  });
  it("takes a badge's merits as a quick value, else as a custom value; flags and notes award none", () => {
    const d = emptyDraft("stu_1");
    expect(withBadge(d, { id: "b1", name: "Academic Leadership", kind: "praise", merits: 10 })).toMatchObject({ badge: "Academic Leadership", merits: 10, custom: false });
    expect(withBadge(d, { id: "x", name: "Kind Heart", kind: "praise", merits: 2 })).toMatchObject({ custom: true, customMerits: "2" });
    expect(meritsAwarded({ ...d, kind: "flag" })).toBe(0);
    expect(meritsAwarded({ ...d, custom: true, customMerits: "12" })).toBe(12);
  });
  it("writes the app's cl_behaviour shape with the teacher stamp, status from the options and the evidence", () => {
    const d = { ...emptyDraft("stu_1"), badge: "Peer Tutoring", note: "  Helped two classmates ", merits: 10 };
    expect(logDoc(d, { staffId: "stf_1", teacher: "Anita", classId: "cls_10B", now })).toEqual({
      studentId: "stu_1", classId: "cls_10B", kind: "praise", badge: "Peer Tutoring", context: "General", note: "Helped two classmates", merits: 10, teacher: "Anita",
      at: "2026-11-23T12:00:00.000Z", status: "Logged to Dossier", notify: false, dossier: true, nominated: false, attachment: null, teacherId: "stf_1", ord: now.getTime() * 1000,
    });
    const told = logDoc({ ...d, kind: "flag", notify: true, context: "Assembly" }, { staffId: "stf_1", teacher: "", classId: "cls_10B", now, evidence: { name: "a.jpg", url: "https://f/a", path: "p/a", contentType: "image/jpeg" } });
    expect(told).toMatchObject({ kind: "flag", merits: 0, context: "Assembly", status: "Parent notified", teacher: "Teacher", attachment: "a.jpg", attachmentUrl: "https://f/a", attachmentPath: "p/a", attachmentType: "image/jpeg" });
    expect(logDoc({ ...d, dossier: false }, { staffId: "stf_1", teacher: "A", classId: "c", now }).status).toBe("Logged");
  });
  it("accepts PNG, JPG and PDF evidence up to 10 MB", () => {
    expect(evidenceError({ name: "a.png", type: "image/png", size: 100 })).toBe("");
    expect(evidenceError({ name: "a.pdf", type: "", size: 100 })).toBe("");
    expect(evidenceError({ name: "a.gif", type: "image/gif", size: 100 })).toBe("Attach a PNG, JPG or PDF");
    expect(evidenceError({ name: "a.jpg", type: "image/jpeg", size: 11 * 1024 * 1024 })).toBe("The file is over 10 MB");
  });
});

describe("custom badges", () => {
  it("needs a unique name of at most 30 characters and is stored as a custom praise badge appended to the catalogue", () => {
    const b = emptyBadge();
    expect(validateBadge(b, DEFAULT_BADGES)).toBe("Enter a badge name");
    expect(validateBadge({ ...b, name: "x".repeat(31) }, DEFAULT_BADGES)).toBe("At most 30 characters");
    expect(validateBadge({ ...b, name: " late arrival " }, DEFAULT_BADGES)).toBe("A badge with this name exists");
    expect(validateBadge({ ...b, name: "Kind Heart" }, DEFAULT_BADGES)).toBe("");
    expect(badgeDoc({ ...b, name: " Kind Heart ", merits: 2 }, "stf_1", now)).toEqual({
      name: "Kind Heart", kind: "praise", category: "Academic Excellence", icon: "trophy", theme: "Classic Academic Blue", merits: 2, custom: true, teacherId: "stf_1", ord: -now.getTime() * 1000,
    });
  });
});

describe("sharing with parents", () => {
  it("the status follows the Notify parent switch", () => {
    expect(statusFor(true, false)).toBe("Parent notified");
    expect(statusFor(false, true)).toBe("Logged to Dossier");
    expect(statusFor(false)).toBe("Logged to Dossier");
    expect(statusFor(false, false)).toBe("Logged");
  });
  it("says whether and where the parents' copy went", () => {
    expect(shareLabel({})).toBe("Not shared with parents");
    expect(shareLabel({ notify: true })).toBe("Sending to the parent app…");
    expect(shareLabel({ notify: true, deliveredTo: 1 })).toBe("Sent to 1 parent login");
    expect(shareLabel({ notify: true, deliveredTo: 3 })).toBe("Sent to 3 parent logins");
    expect(shareLabel({ notify: true, deliveredTo: 0 })).toBe("Shared · no parent login yet");
  });
  it("evidence goes to the teacher's behaviour folder, one folder per log, with a storage-safe name", () => {
    expect(safeFileName("C:\\photos\\My photo (1).jpg")).toBe("My_photo__1_.jpg");
    expect(evidencePath("S1", "stf_1", "bh_1", "cert.pdf", 1700000000000)).toBe("schools/S1/behaviour/stf_1/bh_1/1700000000000_cert.pdf");
  });
});
