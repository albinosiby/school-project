import { describe, expect, it } from "vitest";
import { agoLabel, applyFilter, filtersOf, groupOf, grouped, hrefLabel, notificationHref, toneOf, type NotificationDoc } from "./logic";

describe("notification targets", () => {
  it.each([
    [{ route: "/messages/thr_s1_stf_1", type: "message" }, "/me/messages?thread=thr_s1_stf_1"],
    [{ route: "/messages/thread/thr_s1_stf_1", type: "meeting" }, "/me/messages?thread=thr_s1_stf_1"],
    [{ route: "/homework/hw_9", type: "homework" }, "/me/assignments/hw_9"],
    [{ route: "/lesson-plans/ls_1", type: "lesson" }, "/me/plans"],
    [{ route: "/notifications", type: "lesson" }, "/me/lesson-plans"],
    [{ route: "/circulars", type: "circular" }, "/me/notices"],
    [{ route: "/notifications", type: "event" }, "/me/notices"],
    [{ route: "/timetable", type: "substitution" }, "/me/substitutions"],
    [{ route: "/timetable", type: "other" }, "/me/timetable"],
    [{ route: "/leave-management", type: "leave" }, "/me/leave"],
    [{ route: "/leave-management/students", type: "leave" }, "/me/classes"],
    [{ route: "/classes", type: "assignment" }, "/me/classes"],
    [{ route: "/exam-duties", type: "exam" }, "/me/duties"],
    [{ route: "/marks", type: "exam" }, "/me/marks"],
    [{ route: "/attendance", type: "attendance", title: "Regularization approved" }, "/me/leave"],
    [{ route: "/attendance", type: "attendance", title: "Mark attendance" }, "/me/attendance"],
    [{ route: "/meetings", type: "ptm" }, "/me/meetings"],
    [{ route: "/notifications", type: "ptm" }, "/me/meetings"],
    [{ route: "/live-classes", type: "live" }, "/me/live"],
    [{ route: "", type: "unknown" }, ""],
  ])("%o -> %s", (n, href) => { expect(notificationHref(n)).toBe(href); });

  it("labels the target", () => {
    expect(hrefLabel("/me/assignments/hw_1")).toBe("Open assignment");
    expect(hrefLabel("/me/messages?thread=t")).toBe("Open conversation");
    expect(hrefLabel("/me/meetings")).toBe("Open parent meetings");
    expect(hrefLabel("/me/somewhere")).toBe("Open");
  });
});

describe("inbox", () => {
  const now = new Date(2026, 10, 27, 12, 0);
  const rows: NotificationDoc[] = [
    { id: "a", category: "Duties", read: false, at: new Date(2026, 10, 27, 11, 50).toISOString() },
    { id: "b", category: "Messages", read: true, at: new Date(2026, 10, 26, 9, 5).toISOString() },
    { id: "c", category: "Academic", read: false, at: new Date(2026, 10, 23, 9, 0).toISOString() },
    { id: "d", category: "Zeta", read: true, at: new Date(2026, 9, 1).toISOString() },
  ];
  it("offers All, Unread and the present categories in the app's order", () => {
    expect(filtersOf(rows)).toEqual([
      { id: "all", label: "All", count: 4 }, { id: "unread", label: "Unread", count: 2 }, { id: "Academic", label: "Academic", count: 1 },
      { id: "Duties", label: "Duties", count: 1 }, { id: "Messages", label: "Messages", count: 1 }, { id: "Zeta", label: "Zeta", count: 1 },
    ]);
    expect(filtersOf(rows.map((r) => ({ ...r, read: true }))).map((f) => f.id)).not.toContain("unread");
    expect(applyFilter(rows, "unread").map((r) => r.id)).toEqual(["a", "c"]);
    expect(applyFilter(rows, "Messages").map((r) => r.id)).toEqual(["b"]);
  });

  it("groups by day and labels the time", () => {
    expect(grouped(rows, now).map((g) => [g.group, g.items.map((i) => i.id)])).toEqual([["Today", ["a"]], ["Yesterday", ["b"]], ["Earlier this week", ["c"]], ["Older", ["d"]]]);
    expect(groupOf("bad", now)).toBe("Older");
    expect(agoLabel(rows[0]!.at!, now)).toBe("10m ago");
    expect(agoLabel(new Date(2026, 10, 27, 11, 59, 40).toISOString(), now)).toBe("now");
    expect(agoLabel(new Date(2026, 10, 27, 9, 0).toISOString(), now)).toBe("3h ago");
    expect(agoLabel(rows[1]!.at!, now)).toMatch(/^Yesterday, 9:05 AM$/i);
    expect(toneOf("ptm")).toBe("purple");
    expect(toneOf("x")).toBe("neutral");
  });
});
