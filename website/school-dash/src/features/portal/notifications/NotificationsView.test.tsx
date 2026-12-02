import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authState, dialog, getRow, renderUI, screen, seed, within, writes } from "@/test/render";
import { NotificationsView } from "./NotificationsView";

const iso = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString();
const base = () => seed({
  staff: [{ id: "stf_1", name: "Anita Rao" }],
  hm_notifications: [
    { id: "n1", teacherId: "stf_1", type: "ptm", category: "Duties", tag: "Parent Meeting", title: "Meeting booked: Aarav (10-B)", body: "Fri 27 Nov · Virtual · Maths", route: "/notifications", read: false, at: iso(27, 11, 30) },
    { id: "n2", teacherId: "stf_1", type: "homework", category: "Homework", tag: "Due today", title: "Due today: Fractions", body: "2 of 3 handed in", route: "/homework/hw_9", read: false, at: iso(27, 7) },
    { id: "n3", teacherId: "stf_1", type: "circular", category: "Academic", tag: "School update", title: "Sports day", body: "Wear whites", route: "/circulars", read: true, at: iso(26, 9) },
    { id: "n4", teacherId: "stf_1", type: "message", category: "Messages", tag: "Parent Message", title: "Rahul (Aarav)", body: "Thank you", route: "/messages/thr_s1_stf_1", read: true, at: iso(20, 9) },
    { id: "nx", teacherId: "stf_2", type: "leave", category: "Duties", title: "Someone else's", read: false, at: iso(27, 10) },
  ],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 27, 12, 0));
  authState.user = { id: "uid_t", email: "t@s.in", organizationName: "", schoolId: "sch_test", role: "teacher", staffId: "stf_1", staffRole: "teacher", name: "Anita" };
});
afterEach(() => vi.useRealTimers());

describe("Notifications", () => {
  it("groups the own inbox by day, newest first, with unread marks and filters", async () => {
    base();
    const { user } = renderUI(<NotificationsView />);
    expect(screen.getByText("2 unread")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Today", "Yesterday", "Older"]);
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Meeting booked: Aarav (10-B)", "Due today: Fractions", "Sports day", "Rahul (Aarav)"]);
    expect(screen.queryByText("Someone else's")).not.toBeInTheDocument();
    const first = screen.getByRole("article", { name: "Meeting booked: Aarav (10-B)" });
    expect(within(first).getByLabelText("Unread")).toBeInTheDocument();
    expect(first).toHaveTextContent("30m ago");
    expect(within(screen.getByRole("group", { name: "Filter" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["All 4", "Unread 2", "Academic 1", "Duties 1", "Homework 1", "Messages 1"]);
    await user.click(screen.getByRole("button", { name: "Unread 2" }));
    expect(screen.getAllByRole("article")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Messages 1" }));
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Rahul (Aarav)"]);
    expect(writes).toHaveLength(0);
  });

  it("opening one marks it read and links to the matching portal page", async () => {
    base();
    const { user } = renderUI(<NotificationsView />);
    const item = screen.getByRole("article", { name: "Due today: Fractions" });
    await user.click(within(item).getByRole("button", { expanded: false }));
    expect(getRow("hm_notifications", "n2")).toMatchObject({ read: true });
    expect(writes[writes.length - 1]).toMatchObject({ op: "update", coll: "hm_notifications", id: "n2", data: { read: true } });
    expect(within(item).getByRole("link", { name: /Open assignment/ })).toHaveAttribute("href", "/me/assignments/hw_9");
    await user.click(within(screen.getByRole("article", { name: "Meeting booked: Aarav (10-B)" })).getByRole("button", { expanded: false }));
    expect(screen.getByRole("link", { name: /Open parent meetings/ })).toHaveAttribute("href", "/me/meetings");
    await user.click(within(screen.getByRole("article", { name: "Rahul (Aarav)" })).getByRole("button", { expanded: false }));
    expect(screen.getByRole("link", { name: /Open conversation/ })).toHaveAttribute("href", "/me/messages?thread=thr_s1_stf_1");
  });

  it("marks one unread again, marks all read and clears the read ones", async () => {
    base();
    const { user } = renderUI(<NotificationsView />);
    await user.click(screen.getByRole("button", { name: 'Mark "Sports day" unread' }));
    expect(getRow("hm_notifications", "n3")).toMatchObject({ read: false });
    expect(screen.getByText("3 unread")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(await screen.findByText("3 marked as read")).toBeInTheDocument();
    expect(["n1", "n2", "n3", "n4"].map((id) => getRow<{ read: boolean }>("hm_notifications", id)!.read)).toEqual([true, true, true, true]);
    expect(getRow("hm_notifications", "nx")).toMatchObject({ read: false });
    expect(screen.getByText("All caught up")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear read notifications" }));
    await user.click(within(dialog("Clear read notifications?")).getByRole("button", { name: "Clear 4" }));
    expect(await screen.findByText("4 notifications cleared")).toBeInTheDocument();
    expect(getRow("hm_notifications", "n1")).toBeUndefined();
    expect(getRow("hm_notifications", "nx")).toBeDefined();
    expect(screen.getByText("No notifications")).toBeInTheDocument();
  });

  it("works for non-teaching staff too", () => {
    base();
    authState.user = { ...authState.user!, role: "staff", staffRole: "accountant" };
    renderUI(<NotificationsView />);
    expect(screen.getAllByRole("article")).toHaveLength(4);
  });
});
