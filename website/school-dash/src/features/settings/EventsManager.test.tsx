import { describe, expect, it } from "vitest";
import { fireEvent, within } from "@testing-library/react";
import { AcademicCalendarSettings } from "./AcademicCalendarSettings";
import { field, renderUI, rowsOf, screen, seed } from "@/test/render";

const TE = { key: "term_exam", name: "Term exam", short: "TE", count: 1 };
const classes = ["LKG", "UKG", "11", "12"].map((g) => ({ id: `cls_${g}A`, grade: g, section: "A" }));
const kg = { id: "pat_kindergarten", name: "Kindergarten", periodLabel: "Term", grades: ["LKG", "UKG"], periods: [{ id: "t1", name: "Term 1", exams: [TE] }] };
const senior = { id: "pat_senior", name: "Senior", periodLabel: "Semester", grades: ["11", "12"], periods: [{ id: "s1", name: "Semester 1", exams: [TE] }] };
const year = { id: "academic_calendar", start: "2026-06-01", end: "2027-03-31" };

describe("Academic Calendar: events", () => {
  it("adds an event of the year for the whole school or one set of grades, changes it and removes it", async () => {
    seed({ classes, set_academic_patterns: [kg, senior], set_config: [year] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    await user.click(await screen.findByRole("tab", { name: /Events/ }));
    const panel = screen.getByRole("tabpanel", { name: "Events" });
    expect(panel).toHaveTextContent("No events yet");

    await user.click(within(panel).getByRole("button", { name: "Add event" }));
    const form = within(panel).getByLabelText("New event");
    await user.click(within(form).getByRole("button", { name: "Add event" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Enter the event's name");
    fireEvent.change(field("Event name", form), { target: { value: "Sports Day" } });
    fireEvent.change(field("First day", form), { target: { value: "2026-11-14" } });
    await user.click(within(form).getByRole("button", { name: "Add event" }));
    expect(await screen.findByText("Sports Day added to the calendar")).toBeInTheDocument();
    expect(rowsOf("calendar_events")).toEqual([expect.objectContaining({
      title: "Sports Day", category: "sports", start: "2026-11-14", end: "2026-11-14", grades: [], status: "published", allDay: true, notifyApp: false, remindApp: true })]);
    expect(within(panel).getByLabelText("Sports Day event")).toHaveTextContent("Whole school");
    expect(screen.getByRole("tab", { name: /Events/ })).toHaveTextContent("1");

    // for one set of grades, over two days
    await user.click(within(panel).getByRole("button", { name: "Change Sports Day" }));
    const change = within(panel).getByLabelText("Change event");
    fireEvent.change(field("Last day", change), { target: { value: "2026-11-15" } });
    fireEvent.change(field("For", change), { target: { value: "pat_senior" } });
    await user.click(within(change).getByRole("button", { name: "Save event" }));
    expect(await screen.findByText("Sports Day saved")).toBeInTheDocument();
    expect(rowsOf("calendar_events")[0]).toMatchObject({ end: "2026-11-15", grades: ["11", "12"] });
    expect(within(panel).getByLabelText("Sports Day event")).toHaveTextContent(/14 Nov 2026 – 15 Nov 2026 · 2 days.*Senior/);

    await user.click(within(panel).getByRole("button", { name: "Remove Sports Day" }));
    await user.click(within(panel).getByRole("button", { name: "Yes, remove" }));
    expect(await screen.findByText("Sports Day removed")).toBeInTheDocument();
    expect(rowsOf("calendar_events")).toEqual([]);
  });

  it("refuses an event outside the academic year, and lists the events the calendar page added", async () => {
    seed({ classes, set_academic_patterns: [kg], set_config: [year],
      calendar_events: [{ id: "e1", title: "Annual Day", category: "sports", start: "2026-12-20", end: "2026-12-20", status: "published", grades: [] },
        { id: "e2", title: "Draft trip", category: "sports", start: "2026-12-22", end: "2026-12-22", status: "draft", grades: [] }] });
    const { user } = renderUI(<AcademicCalendarSettings />);
    await user.click(await screen.findByRole("tab", { name: /Events/ }));
    const panel = screen.getByRole("tabpanel", { name: "Events" });
    expect(within(panel).getByLabelText("Annual Day event")).toBeInTheDocument();
    expect(within(panel).queryByText("Draft trip")).not.toBeInTheDocument();
    expect(screen.getByLabelText("In December 2026")).toHaveTextContent("Annual Day");
    await user.click(within(panel).getByRole("button", { name: "Add event" }));
    const form = within(panel).getByLabelText("New event");
    fireEvent.change(field("Event name", form), { target: { value: "Reunion" } });
    fireEvent.change(field("First day", form), { target: { value: "2027-05-01" } });
    await user.click(within(form).getByRole("button", { name: "Add event" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("The event must be within the academic year");
    expect(rowsOf("calendar_events")).toHaveLength(2);
  });
});
