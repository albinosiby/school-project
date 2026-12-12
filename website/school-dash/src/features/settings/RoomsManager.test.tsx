import { describe, expect, it, vi } from "vitest";
import { fireEvent, within } from "@testing-library/react";
import { RoomsManager } from "./RoomsManager";
import { allRooms, blocksChange, floorName, readRoom, roomError, roomNumbers, searchRooms, seatingCheck, type Block } from "./rooms";
import { dialog, field, getRow, renderUI, rowsOf, screen, seed } from "@/test/render";

const classes = [{ id: "cls_10A", grade: "10", section: "A", room: "204" }, { id: "cls_10B", grade: "10", section: "B", room: "" }, { id: "cls_9A", grade: "9", section: "A", room: "" }];
const lab = { id: "r_lab", kind: "lab", number: "L1", name: "Physics lab", classId: "", block: "Science block", benches: 0, tables: 12, seats: 36, items: [{ name: "Microscope", qty: 10 }, { name: "Projector", qty: 1 }], notes: "" };
const library = { id: "r_lib", kind: "library", number: "12", name: "Main library", classId: "", block: "", benches: 0, tables: 8, seats: 40, items: [{ name: "Bookshelf", qty: 14 }], notes: "" };

describe("rooms", () => {
  it("lists the saved rooms and a classroom for each class home room not saved yet, in room-number order", () => {
    const rooms = allRooms([lab, library] as never, classes);
    expect(rooms.map((r) => [r.number, r.kind, r.id])).toEqual([["12", "library", "r_lib"], ["204", "classroom", ""], ["L1", "lab", "r_lab"]]);
    expect(allRooms([{ id: "r1", kind: "classroom", number: "204", classId: "cls_10A" }], classes)).toHaveLength(1);
  });

  it("finds rooms by number, class, name, type or a thing in them", () => {
    const rooms = allRooms([lab, library] as never, classes);
    const find = (q: string) => searchRooms(rooms, classes, q).map((r) => r.number);
    expect(find("204")).toEqual(["204"]);
    expect(find("10-a")).toEqual(["204"]);
    expect(find("grade 10")).toEqual(["204"]);
    expect(find("physics")).toEqual(["L1"]);
    expect(find("library")).toEqual(["12"]);
    expect(find("projector")).toEqual(["L1"]);
    expect(find("science block lab")).toEqual(["L1"]);
    expect(find("zzz")).toEqual([]);
  });

  it("refuses a room without a number, a number or class used twice, and an unnamed lab", () => {
    const rooms = allRooms([lab, { id: "r1", kind: "classroom", number: "204", classId: "cls_10A" }] as never, classes);
    const draft = (patch: object) => readRoom({ id: "", kind: "classroom", ...patch } as never);
    expect(roomError(draft({}), rooms)).toBe("Enter the room number");
    expect(roomError(draft({ number: "l1" }), rooms)).toBe("Room l1 is already in the list");
    expect(roomError(draft({ number: "300", classId: "cls_10A" }), rooms)).toBe("That class already has a room");
    expect(roomError(draft({ number: "301", kind: "lab" }), rooms)).toBe("Enter a name for this lab");
    expect(roomError(draft({ number: "301", kind: "lab", name: "Chemistry lab" }), rooms)).toBe("");
  });
});

describe("Rooms in Settings", () => {
  it("shows every room, searches them, and adds a lab with its tables, seats and property", async () => {
    seed({ classes, set_rooms: [library] });
    const { user } = renderUI(<RoomsManager />);
    const list = await screen.findByRole("list", { name: "Rooms" });
    expect(within(list).getAllByRole("listitem").filter((li) => li.getAttribute("aria-label")?.startsWith("Room ")).map((li) => li.getAttribute("aria-label"))).toEqual(["Room 12", "Room 204"]);
    expect(within(list).getByLabelText("Room 204")).toHaveTextContent("Class 10-A");
    expect(within(list).getByLabelText("Room 204")).toHaveTextContent("Details not added yet");
    expect(screen.getByLabelText("Rooms summary")).toHaveTextContent("2 classes without a room");

    await user.type(screen.getByLabelText("Search rooms"), "bookshelf");
    expect(within(list).queryByLabelText("Room 204")).not.toBeInTheDocument();
    expect(within(list).getByLabelText("Room 12")).toHaveTextContent("Bookshelf×14");
    await user.clear(screen.getByLabelText("Search rooms"));

    await user.click(screen.getByRole("button", { name: "Add room" }));
    const form = dialog();
    fireEvent.change(field("Type", form), { target: { value: "lab" } });
    fireEvent.change(field("Room number", form), { target: { value: "12" } });
    fireEvent.change(field("Name", form), { target: { value: "Chemistry lab" } });
    expect(form).toHaveTextContent("Room 12 already exists: Main library");
    expect(within(form).getByRole("button", { name: "Save room" })).toBeDisabled();
    fireEvent.change(field("Room number", form), { target: { value: "L2" } });
    fireEvent.change(field("Tables", form), { target: { value: "10" } });
    fireEvent.change(field("Seating capacity", form), { target: { value: "30" } });
    await user.click(within(form).getByRole("button", { name: "Add item" }));
    fireEvent.change(within(form).getByLabelText("Item 1"), { target: { value: "Burner" } });
    fireEvent.change(within(form).getByLabelText("Item 1 count"), { target: { value: "15" } });
    await user.click(within(form).getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room L2 added")).toBeInTheDocument();
    expect(rowsOf("set_rooms").find((r) => r.number === "L2")).toMatchObject({ kind: "lab", name: "Chemistry lab", tables: 10, seats: 30, benches: 0, classId: "", items: [{ name: "Burner", qty: 15 }] });
    expect(within(list).getByLabelText("Room L2")).toHaveTextContent("Chemistry lab");
  });

  it("saves a class's home room as a classroom, moves it to another class and keeps the classes' rooms in step", async () => {
    seed({ classes, set_rooms: [] });
    const { user } = renderUI(<RoomsManager />);
    await user.click(await screen.findByRole("button", { name: "Edit room 204" }));
    let form = dialog();
    expect(field("Home room of class", form)).toHaveValue("cls_10A");
    fireEvent.change(field("Benches", form), { target: { value: "20" } });
    fireEvent.change(field("Seating capacity", form), { target: { value: "40" } });
    await user.click(within(form).getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room 204 added")).toBeInTheDocument();
    expect(rowsOf("set_rooms")).toEqual([expect.objectContaining({ kind: "classroom", number: "204", classId: "cls_10A", benches: 20, seats: 40 })]);

    await user.click(screen.getByRole("button", { name: "Edit room 204" }));
    form = dialog();
    fireEvent.change(field("Home room of class", form), { target: { value: "cls_9A" } });
    fireEvent.change(field("Room number", form), { target: { value: "205" } });
    await user.click(within(form).getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room 205 saved")).toBeInTheDocument();
    expect(getRow("classes", "cls_10A")).toMatchObject({ room: "" });
    expect(getRow("classes", "cls_9A")).toMatchObject({ room: "205" });

    await user.click(screen.getByRole("button", { name: "Remove room 205" }));
    await user.click(within(dialog()).getByRole("button", { name: "Yes, remove" }));
    expect(await screen.findByText("Room 205 removed")).toBeInTheDocument();
    expect(rowsOf("set_rooms")).toEqual([]);
    expect(getRow("classes", "cls_9A")).toMatchObject({ room: "" });
  });
});

describe("blocks and floors", () => {
  const main: Block = { id: "b1", name: "Main block", floors: [{ id: "f0", name: "Ground floor" }, { id: "f1", name: "1st floor" }] };
  const rooms = allRooms([{ ...lab, block: "Main block", floor: "1st floor" }] as never, []);

  it("names floors from the ground up", () => {
    expect([0, 1, 2, 3, 4, 11, 21].map(floorName)).toEqual(["Ground floor", "1st floor", "2nd floor", "3rd floor", "4th floor", "11th floor", "21st floor"]);
  });

  it("renames a block and a floor on their rooms, and refuses to remove one that has rooms", () => {
    const renamed = blocksChange([main], [{ ...main, name: "Science block", floors: [main.floors[0]!, { id: "f1", name: "First floor" }] }], rooms);
    expect(renamed).toMatchObject({ error: "", remove: [], renames: [{ id: "r_lab", patch: { block: "Science block", floor: "First floor" } }] });
    expect(blocksChange([main], [], rooms).error).toBe("1 room is in Main block. Move them to another block first.");
    expect(blocksChange([main], [{ ...main, floors: [main.floors[0]!] }], rooms).error).toBe("1 room is on the 1st floor of Main block. Move them first.");
    expect(blocksChange([main], [{ ...main, floors: [main.floors[1]!] }], rooms)).toMatchObject({ error: "", renames: [] });
    expect(blocksChange([main], [main, { id: "b2", name: "main block", floors: [] }], rooms).error).toBe("Two blocks have the same name");
    expect(blocksChange([], [{ id: "b2", name: "", floors: [] }], rooms).error).toBe("Enter a name for every block");
  });

  it("adds a block with floors, then places a room on one and filters by block", async () => {
    seed({ classes: [], set_rooms: [library] });
    const { user } = renderUI(<RoomsManager />);
    await user.click(await screen.findByRole("button", { name: "Blocks & floors" }));
    let box = dialog();
    await user.click(within(box).getByRole("button", { name: "Add block" }));
    fireEvent.change(field("Block name", box), { target: { value: "Main block" } });
    await user.click(within(box).getByRole("button", { name: "Add floor to block 1" }));
    expect(within(box).getByLabelText("Block 1 floor 2")).toHaveValue("1st floor");
    await user.click(within(box).getByRole("button", { name: "Save blocks" }));
    expect(await screen.findByText("Blocks and floors saved")).toBeInTheDocument();
    expect(rowsOf("set_blocks")).toEqual([expect.objectContaining({ name: "Main block", floors: [expect.objectContaining({ name: "Ground floor" }), expect.objectContaining({ name: "1st floor" })] })]);

    await user.click(screen.getByRole("button", { name: "Edit room 12" }));
    box = dialog();
    expect(field("Floor", box)).toBeDisabled();
    fireEvent.change(field("Block", box), { target: { value: "Main block" } });
    fireEvent.change(field("Floor", box), { target: { value: "1st floor" } });
    await user.click(within(box).getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room 12 saved")).toBeInTheDocument();
    expect(getRow("set_rooms", "r_lib")).toMatchObject({ block: "Main block", floor: "1st floor" });
    expect(screen.getByLabelText("Room 12")).toHaveTextContent("Main block · 1st floor");
    fireEvent.change(screen.getByLabelText("Block"), { target: { value: "Main block" } });
    expect(screen.getByLabelText("Room 12")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search rooms"), "1st floor");
    expect(screen.getByLabelText("Room 12")).toBeInTheDocument();
  });
});

describe("a classroom's seating against its class's capacity", () => {
  const withCap = [{ id: "cls_10A", grade: "10", section: "A", room: "204", capacity: 40 }, { id: "cls_10B", grade: "10", section: "B", room: "", capacity: 35 }];

  it("says whether the seats match, fall short or are more", () => {
    const check = (seats: number) => seatingCheck({ seats }, withCap[0]);
    expect(check(40)).toEqual({ state: "match", capacity: 40, by: 0 });
    expect(check(36)).toEqual({ state: "short", capacity: 40, by: 4 });
    expect(check(45)).toEqual({ state: "spare", capacity: 40, by: 5 });
    expect(check(0)).toEqual({ state: "unset", capacity: 40, by: 40 });
    expect(seatingCheck({ seats: 30 }, { id: "c" })).toBeNull();
    expect(seatingCheck({ seats: 30 })).toBeNull();
  });

  it("starts a classroom from its class's capacity, and flags a room with fewer seats", async () => {
    seed({ classes: withCap, set_rooms: [] });
    const { user } = renderUI(<RoomsManager />);
    await user.click(await screen.findByRole("button", { name: "Edit room 204" }));
    let form = dialog();
    expect(field("Seating capacity", form)).toHaveValue(40);
    expect(within(form).getByRole("status")).toHaveTextContent("Matches the capacity of class 10-A (40).");
    fireEvent.change(field("Seating capacity", form), { target: { value: "36" } });
    expect(within(form).getByRole("status")).toHaveTextContent("Class 10-A has a capacity of 40: this room is 4 seats short.");
    await user.click(within(form).getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room 204 added")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Room 204")).getByLabelText("Seating against the class")).toHaveTextContent("4 seats short: the class capacity is 40");
    expect(screen.getByLabelText("Rooms summary")).toHaveTextContent("1 classroom has fewer seats than the class");

    await user.click(screen.getByRole("button", { name: "Edit room 204" }));
    form = dialog();
    await user.click(within(form).getByRole("button", { name: "Use 40" }));
    await user.click(within(form).getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room 204 saved")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Room 204")).getByLabelText("Seating against the class")).toHaveTextContent("Seats match the class capacity (40)");
    expect(getRow("classes", "cls_10A")).toMatchObject({ capacity: 40 });
  });
});

describe("how much of a classroom is occupied", () => {
  it("counts the class's active students against the room's seats", async () => {
    const student = (id: string, classId: string, status = "Active") => ({ id, classId, status, name: id });
    seed({ classes: [{ id: "cls_10A", grade: "10", section: "A", room: "204", capacity: 40 }, { id: "cls_10B", grade: "10", section: "B", room: "205", capacity: 2 }],
      set_rooms: [{ id: "r1", kind: "classroom", number: "204", classId: "cls_10A", seats: 40 }, { id: "r2", kind: "classroom", number: "205", classId: "cls_10B", seats: 2 }, library],
      students: [student("s1", "cls_10A"), student("s2", "cls_10A"), student("s3", "cls_10A", "Left"), student("s4", "cls_10B"), student("s5", "cls_10B"), student("s6", "cls_10B")] });
    renderUI(<RoomsManager />);
    expect(within(await screen.findByLabelText("Room 204")).getByLabelText("Seats occupied")).toHaveTextContent("Occupied2 of 40 seats · 38 free");
    expect(within(screen.getByLabelText("Room 205")).getByLabelText("Seats occupied")).toHaveTextContent("Occupied3 of 2 seats · 1 over");
    expect(within(screen.getByLabelText("Room 12")).queryByLabelText("Seats occupied")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Rooms summary")).toHaveTextContent("Classroom seats occupied5 / 4212% of the classroom seats");
  });
});

describe("free classrooms", () => {
  it("adds a classroom with no class, lists it as free, and connects it to a section later", async () => {
    seed({ classes, set_rooms: [] });
    const { user } = renderUI(<RoomsManager />);
    await user.click(await screen.findByRole("button", { name: "Add room" }));
    const dlg = dialog("Add room");
    fireEvent.change(field("Room number", dlg), { target: { value: "301" } });
    await user.click(within(dlg).getByRole("button", { name: "Save room" }));
    const card = await screen.findByLabelText("Room 301");
    expect(card).toHaveTextContent("Free room: no class sits here.");
    await user.click(screen.getByRole("button", { name: /Free classrooms/ }));
    expect(screen.queryByLabelText("Room 204")).not.toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Connect room 301 to a class" }));
    const edit = dialog("Room 301");
    await user.selectOptions(field("Home room of class", edit), "cls_10B");
    await user.click(within(edit).getByRole("button", { name: "Save room" }));
    expect(getRow("classes", "cls_10B")).toMatchObject({ room: "301" });
    expect(rowsOf("set_rooms")[0]).toMatchObject({ number: "301", classId: "cls_10B" });
  });

  it("refuses a number that is a class's home room not saved yet", () => {
    const rooms = allRooms([], classes);
    expect(roomError(readRoom({ id: "", kind: "library", number: "204", name: "Library" }), rooms)).toBe("Room 204 is already the home room of class 10A");
    expect(roomError(readRoom({ id: "", kind: "classroom", number: "204", classId: "cls_10A" }), rooms)).toBe("");
  });
});

describe("the room number while it is typed", () => {
  it("says at once that the number exists, and which room has it", async () => {
    seed({ classes, set_rooms: [library] });
    const { user } = renderUI(<RoomsManager />);
    await user.click(await screen.findByRole("button", { name: "Add room" }));
    const dlg = dialog("Add room");
    fireEvent.change(field("Room number", dlg), { target: { value: "12" } });
    expect(dlg).toHaveTextContent("Room 12 already exists: Main library");
    expect(within(dlg).getByRole("button", { name: "Save room" })).toBeDisabled();
    fireEvent.change(field("Room number", dlg), { target: { value: "13" } });
    expect(dlg).toHaveTextContent("This room number is free");
    expect(within(dlg).getByRole("button", { name: "Save room" })).toBeEnabled();
  });
});

describe("the floor filter", () => {
  it("shows the floors of the chosen block and lists only the rooms on the chosen floor", async () => {
    seed({ classes: [], set_blocks: [{ id: "b1", name: "Main block", floors: [{ id: "f0", name: "Ground floor" }, { id: "f1", name: "1st floor" }] }],
      set_rooms: [{ id: "r1", kind: "classroom", number: "101", block: "Main block", floor: "Ground floor" }, { id: "r2", kind: "classroom", number: "201", block: "Main block", floor: "1st floor" }] });
    const { user } = renderUI(<RoomsManager />);
    await screen.findByLabelText("Room 101");
    expect(screen.queryByLabelText("Floor")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Block"), "Main block");
    await user.selectOptions(screen.getByLabelText("Floor"), "1st floor");
    expect(screen.getByLabelText("Room 201")).toBeInTheDocument();
    expect(screen.queryByLabelText("Room 101")).not.toBeInTheDocument();
  });
});

describe("the property filter", () => {
  it("finds the rooms with a least count of one property, or any or all of several", async () => {
    seed({ classes: [], set_rooms: [lab, library,
      { id: "r3", kind: "classroom", number: "301", items: [{ name: "Fan", qty: 3 }, { name: "Projector", qty: 2 }] },
      { id: "r4", kind: "classroom", number: "302", items: [{ name: "Fan", qty: 2 }] }] });
    const { user } = renderUI(<RoomsManager />);
    await screen.findByLabelText("Room L1");
    const select = screen.getByLabelText("Filter by property");
    expect(within(select).getByRole("option", { name: "Projector · 3 in 2 rooms" })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "Fan · 5 in 2 rooms" })).toBeInTheDocument();
    await user.selectOptions(select, "fan");
    fireEvent.change(screen.getByLabelText("At least how many Fan"), { target: { value: "3" } });
    const shown = () => ["12", "301", "302", "L1"].filter((n) => screen.queryByLabelText(`Room ${n}`));
    expect(shown()).toEqual(["301"]);
    await user.selectOptions(screen.getByLabelText("Filter by property"), "projector"); // fan 3 or projector
    expect(shown()).toEqual(["301", "L1"]);
    expect(screen.getByRole("group", { name: "Property filter" })).toHaveTextContent("2 rooms found");
    await user.selectOptions(screen.getByLabelText("Match"), "all");
    expect(shown()).toEqual(["301"]);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(shown()).toEqual(["12", "301", "302", "L1"]);
  });
});

describe("several rooms at once", () => {
  it("reads numbers separated by commas and a span of numbers", () => {
    expect(roomNumbers("98, 99,100")).toEqual(["98", "99", "100"]);
    expect(roomNumbers("98-100, 100, L-2")).toEqual(["98", "99", "100", "L-2"]);
    expect(roomNumbers(" 204 ")).toEqual(["204"]);
  });

  it("adds a lab's three rooms in one go, each with the same details", async () => {
    seed({ classes: [], set_rooms: [] });
    const { user } = renderUI(<RoomsManager />);
    await user.click(await screen.findByRole("button", { name: "Add room" }));
    const dlg = dialog("Add room");
    fireEvent.change(field("Type", dlg), { target: { value: "lab" } });
    fireEvent.change(field("Room number", dlg), { target: { value: "98-100" } });
    fireEvent.change(field("Name", dlg), { target: { value: "Computer lab" } });
    fireEvent.change(field("Seating capacity", dlg), { target: { value: "30" } });
    expect(dlg).toHaveTextContent("3 rooms will be added with these details: 98, 99, 100");
    await user.click(within(dlg).getByRole("button", { name: "Add 3 rooms" }));
    expect(rowsOf("set_rooms").map((r) => [r.number, r.kind, r.name, r.seats]).sort((x, y) => Number(x[0]) - Number(y[0]))).toEqual([["98", "lab", "Computer lab", 30], ["99", "lab", "Computer lab", 30], ["100", "lab", "Computer lab", 30]]);
  });
});

describe("the current period in each room", () => {
  it("shows the lesson the timetable has in the room now", async () => {
    const time = await import("@/lib/useNow");
    vi.spyOn(time, "useNow").mockReturnValue(Date.parse("2026-11-11T09:55:00+05:30"));
    seed({ classes, set_rooms: [{ id: "r204", kind: "classroom", number: "204", classId: "cls_10A" }, lab],
      staff: [{ id: "ravi", name: "Ravi Kumar" }],
      set_config: [{ id: "bell", start: "09:00", end: "13:00", periodCount: 4, periodLength: 40, breaks: [{ name: "Morning break", start: "10:20", duration: 20 }] }, { id: "regional", timezone: "Asia/Kolkata" }],
      ops_periods: [{ id: "p", classId: "cls_10A", grade: "10", section: "A", day: "Wed", period: 2, subject: "Mathematics", teacher: "Ravi Kumar", teacherId: "ravi", room: "" }] });
    renderUI(<RoomsManager />);
    expect(within(await screen.findByLabelText("Room 204")).getByLabelText("This period")).toHaveTextContent("10-A · Mathematics · Ravi Kumar");
    expect(within(screen.getByLabelText("Room L1")).getByLabelText("This period")).toHaveTextContent("no lesson here");
  });
});
