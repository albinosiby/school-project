import { expect, it } from "vitest";
import { AttendancePolicySettings } from "./AttendancePolicySettings";
import { SettingsPage } from "./SettingsPage";
import { attendanceThresholdInput, minimumAttendance, minimumAttendanceFor } from "@/lib/attendancePolicy";
import { field, getRow, renderUI, screen, seed, setUrl, writesTo } from "@/test/render";

it("places the threshold editor in Leave & Role Policies, not Academic Year", () => {
  setUrl("/settings?section=year");
  const { unmount } = renderUI(<SettingsPage />);
  expect(screen.queryByLabelText("Minimum attendance (%)")).not.toBeInTheDocument();
  unmount();
  setUrl("/settings?section=role-policies");
  renderUI(<SettingsPage />);
  expect(field("Minimum attendance (%)")).toHaveValue(75);
  expect(screen.getByRole("tabpanel", { name: "Leave & Role Policies" })).toContainElement(field("Minimum attendance (%)"));
});

it("sets a minimum per grade; an empty grade uses the school minimum", async () => {
  seed({ set_config: [{ id: "attendance_policy", minimumPercent: 75 }],
    classes: [{ id: "cls_10A", grade: "10", section: "A" }, { id: "cls_10B", grade: "10", section: "B" }, { id: "cls_LKGA", grade: "LKG", section: "A" }] });
  const { user, unmount } = renderUI(<AttendancePolicySettings />);
  expect(screen.queryByLabelText("Grade 10 minimum attendance (%)")).not.toBeInTheDocument();
  await user.click(screen.getByLabelText("Set for each grade"));
  expect(screen.getByLabelText("Grade LKG minimum attendance (%)")).toHaveAttribute("placeholder", "75");
  await user.type(screen.getByLabelText("Grade 10 minimum attendance (%)"), "80");
  await user.click(screen.getByRole("button", { name: "Save attendance settings" }));
  expect(getRow("set_config", "attendance_policy")).toMatchObject({ minimumPercent: 75, byGrade: { 10: 80 } });
  unmount(); renderUI(<AttendancePolicySettings />);
  expect(screen.getByLabelText("Set for each grade")).toBeChecked();
  expect(screen.getByLabelText("Grade 10 minimum attendance (%)")).toHaveValue(80);
  await user.click(screen.getByLabelText("Same for all grades"));
  await user.click(screen.getByRole("button", { name: "Save attendance settings" }));
  expect(getRow("set_config", "attendance_policy")).toMatchObject({ minimumPercent: 75, byGrade: {} });
});

it("rejects an invalid grade minimum", async () => {
  seed({ classes: [{ id: "cls_9A", grade: "9", section: "A" }] });
  const { user } = renderUI(<AttendancePolicySettings />);
  await user.click(screen.getByLabelText("Set for each grade"));
  await user.type(screen.getByLabelText("Grade 9 minimum attendance (%)"), "120");
  await user.click(screen.getByRole("button", { name: "Save attendance settings" }));
  expect(screen.getByText("Grade 9: enter a percentage from 0 to 100.")).toBeInTheDocument();
  expect(writesTo("set_config")).toHaveLength(0);
});

it("reads a grade's minimum, else the school's", () => {
  const policy = { minimumPercent: 70, byGrade: { "Grade 10": 80, LKG: 101 } };
  expect(minimumAttendanceFor(policy, "10")).toBe(80);
  expect(minimumAttendanceFor(policy, "Grade 10")).toBe(80);
  expect(minimumAttendanceFor(policy, "LKG")).toBe(70);
  expect(minimumAttendanceFor(policy, "9")).toBe(70);
  expect(minimumAttendanceFor(undefined, "9")).toBe(75);
});

it("saves and restores the school threshold while preserving other policy fields", async () => {
  seed({ set_config: [{ id: "attendance_policy", minimumPercent: 75, note: "Keep" }] });
  const { user, unmount } = renderUI(<AttendancePolicySettings />);
  await user.clear(field("Minimum attendance (%)"));
  await user.type(field("Minimum attendance (%)"), "82.5");
  await user.click(screen.getByRole("button", { name: "Save attendance settings" }));
  expect(getRow("set_config", "attendance_policy")).toMatchObject({ minimumPercent: 82.5, note: "Keep" });
  expect(writesTo("students")).toHaveLength(0);
  unmount(); renderUI(<AttendancePolicySettings />);
  expect(field("Minimum attendance (%)")).toHaveValue(82.5);
});

it.each(["", "-1", "100.1", "NaN", "Infinity"])("rejects invalid threshold %s", (input) => {
  expect(attendanceThresholdInput(input)).toBeUndefined();
});

it("accepts zero, a decimal and 100 while safely reading missing or invalid saved data", () => {
  for (const value of [0, 50.5, 100]) {
    expect(attendanceThresholdInput(String(value))).toBe(value);
    expect(minimumAttendance(value)).toBe(value);
  }
  expect(minimumAttendance(undefined)).toBe(75);
  expect(minimumAttendance(101)).toBe(75);
});

it("blocks invalid saves and detects a concurrent edit before overwriting it", async () => {
  const { user } = renderUI(<AttendancePolicySettings />);
  await user.clear(field("Minimum attendance (%)"));
  await user.type(field("Minimum attendance (%)"), "101");
  await user.click(screen.getByRole("button", { name: "Save attendance settings" }));
  expect(screen.getByText("Enter a percentage from 0 to 100.")).toBeInTheDocument();
  expect(writesTo("set_config")).toHaveLength(0);
  await user.clear(field("Minimum attendance (%)"));
  await user.type(field("Minimum attendance (%)"), "80");
  seed({ set_config: [{ id: "attendance_policy", minimumPercent: 90 }] });
  await user.click(screen.getByRole("button", { name: "Save attendance settings" }));
  expect(screen.getByText(/changed in another window/)).toBeInTheDocument();
  expect(getRow("set_config", "attendance_policy")).toMatchObject({ minimumPercent: 90 });
  await user.click(screen.getByRole("button", { name: "Reload saved value" }));
  expect(field("Minimum attendance (%)")).toHaveValue(90);
});
