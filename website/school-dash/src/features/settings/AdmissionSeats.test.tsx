import { expect, it, vi } from "vitest";
import { AdmissionSeats } from "./AdmissionSeats";
import { dialog, getRow, renderUI, screen, seed, within } from "@/test/render";

const base = () => seed({
  set_sections: [{ id: "sec_grade9", grade: "Grade 9", stream: "", sections: ["9-A", "9-B"], roster: 0, cap: 70 }],
  classes: [{ id: "cls_9A", grade: "9", section: "A", capacity: 40 }, { id: "cls_9B", grade: "9", section: "B", capacity: 30 }],
  set_rooms: [{ id: "room_1", kind: "classroom", number: "12", classId: "cls_9A", seats: 40 }],
  students: [{ id: "s1", name: "Asha", grade: "9", section: "A", classId: "cls_9A", status: "Active" }],
  adm_seats: [{ id: "adm_seat_9", grade: "9", group: "middle", capacity: 70, rteSeats: 0 }],
});

it("does not raise a section's admission seats above its classroom seats", async () => {
  base();
  const openRooms = vi.fn();
  const { user } = renderUI(<AdmissionSeats onOpenRooms={openRooms} />);
  await user.click(await screen.findByRole("button", { name: "Edit seats of Grade 9" }));
  const dlg = dialog("Edit admission seats");
  const a = within(dlg).getByLabelText("Admission seats for section A");
  await user.clear(a); await user.type(a, "45");
  await user.click(within(dlg).getByRole("button", { name: "Save seats" }));
  expect(within(dlg).getByRole("alert")).toHaveTextContent("Increase the room's seating in Rooms before raising admission seats above 40");
  expect(getRow("classes", "cls_9A")).toMatchObject({ capacity: 40 });
  await user.click(within(dlg).getByRole("button", { name: "Open Rooms" }));
  expect(openRooms).toHaveBeenCalled();
});

it("saves seats the classroom holds, and keeps admissions in step", async () => {
  base();
  const { user } = renderUI(<AdmissionSeats onOpenRooms={() => undefined} />);
  await user.click(await screen.findByRole("button", { name: "Edit seats of Grade 9" }));
  const dlg = dialog("Edit admission seats");
  const a = within(dlg).getByLabelText("Admission seats for section A"), b = within(dlg).getByLabelText("Admission seats for section B");
  await user.clear(a); await user.type(a, "38");
  await user.clear(b); await user.type(b, "35"); // no room seating entered for B: no limit
  await user.click(within(dlg).getByRole("button", { name: "Save seats" }));
  await vi.waitFor(() => expect(getRow("adm_seats", "adm_seat_9")).toMatchObject({ capacity: 73 }));
  expect(getRow("classes", "cls_9A")).toMatchObject({ capacity: 38 });
  expect(getRow("classes", "cls_9B")).toMatchObject({ capacity: 35 });
  expect(getRow("set_sections", "sec_grade9")).toMatchObject({ cap: 73 });
});
