// The school's rooms (`set_rooms/{id}`): every classroom, lab, library, office and other room, each with its room
// number, what it is, and what is in it (benches, tables, seats, property). A classroom may be the home room of one
// class; that class's `room` (read by the timetable and the apps) is kept in step with the room's number.
export type RoomKind = "classroom" | "lab" | "library" | "office" | "staff" | "hall" | "store" | "other";
export type RoomItem = { name: string; qty: number };
export type Room = {
  id: string; kind: RoomKind; number: string; name: string; classId: string;
  /** the names of its block and of its floor there (`set_blocks`), "" = not set */
  block: string; floor: string;
  benches: number; tables: number; seats: number; items: RoomItem[]; notes: string; deleted?: boolean;
};
export type RoomClass = { id: string; grade?: string; section?: string; room?: string; deleted?: boolean;
  /** the section's seats (Classes & Sections); admissions fill the class up to it */
  capacity?: number };

export const ROOM_KINDS: { id: RoomKind; label: string; plural: string; hint: string }[] = [
  { id: "classroom", label: "Classroom", plural: "Classrooms", hint: "e.g. Grade 10 A" },
  { id: "lab", label: "Lab", plural: "Labs", hint: "e.g. Physics lab" },
  { id: "library", label: "Library", plural: "Libraries", hint: "e.g. Main library" },
  { id: "office", label: "Office", plural: "Offices", hint: "e.g. Principal's office" },
  { id: "staff", label: "Staff room", plural: "Staff rooms", hint: "e.g. Staff room 1" },
  { id: "hall", label: "Hall", plural: "Halls", hint: "e.g. Auditorium" },
  { id: "store", label: "Store room", plural: "Store rooms", hint: "e.g. Sports store" },
  { id: "other", label: "Other", plural: "Other rooms", hint: "e.g. Sick room" },
];
export const kindOf = (id: string) => ROOM_KINDS.find((k) => k.id === id) ?? ROOM_KINDS[ROOM_KINDS.length - 1]!;
export const ITEM_SUGGESTIONS = ["Whiteboard", "Blackboard", "Smart board", "Projector", "Fan", "Tube light", "Teacher's table", "Teacher's chair", "Chair", "Cupboard", "Notice board",
  "Computer", "Printer", "Bookshelf", "Microscope", "Lab stool", "Fire extinguisher", "CCTV camera", "Speaker", "Air conditioner", "Dustbin"];

const whole = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const text = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
export const classLabel = (c?: RoomClass) => (c ? `${c.grade ?? ""}${c.section ? `-${c.section}` : ""}` || c.id.replace(/^cls_/, "") : "");

/** A saved room, read safely. */
export const readRoom = (r: Partial<Room> & { id: string }): Room => ({
  id: r.id, kind: kindOf(String(r.kind)).id, number: text(r.number), name: text(r.name), classId: text(r.classId), block: text(r.block), floor: text(r.floor),
  benches: whole(r.benches), tables: whole(r.tables), seats: whole(r.seats), notes: text(r.notes),
  items: Array.isArray(r.items) ? r.items.map((i) => ({ name: text(i?.name), qty: whole(i?.qty) })).filter((i) => i.name) : [],
});

/** What is written for a room. */
export const cleanRoom = (r: Room): Omit<Room, "id"> => {
  const c = readRoom(r);
  const items = c.items.map((i) => ({ name: i.name, qty: i.qty || 1 }));
  return { kind: c.kind, number: c.number, name: c.name, classId: c.kind === "classroom" ? c.classId : "", block: c.block, floor: c.block ? c.floor : "", benches: c.benches, tables: c.tables, seats: c.seats, items, notes: c.notes };
};

/**
 * Every room to show: the saved ones, and a classroom for each class whose home room (set with the class) has not been
 * saved as a room yet (`id` ""; saving it makes it a room).
 */
export function allRooms(saved: (Partial<Room> & { id: string })[], classes: RoomClass[]): Room[] {
  const rooms = saved.filter((r) => !r.deleted).map(readRoom);
  const linked = new Set(rooms.map((r) => r.classId).filter(Boolean));
  const numbers = new Set(rooms.map((r) => r.number.toLowerCase()));
  for (const c of classes) {
    const number = text(c.room);
    if (c.deleted || !number || linked.has(c.id) || numbers.has(number.toLowerCase())) continue;
    rooms.push(readRoom({ id: "", kind: "classroom", number, classId: c.id }));
    numbers.add(number.toLowerCase());
  }
  const key = (r: Room) => r.number.replace(/\d+/g, (d) => d.padStart(6, "0")).toLowerCase();
  return rooms.sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name));
}

export const roomTitle = (r: Room, classes: RoomClass[]) => r.name || (r.classId ? `Class ${classLabel(classes.find((c) => c.id === r.classId))}` : kindOf(r.kind).label);

/** Rooms matching what was typed: a room number, a name, a class ("10-A", "10 A", "grade 10"), a type, a block or a thing in it. */
export function searchRooms(rooms: Room[], classes: RoomClass[], query: string): Room[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rooms;
  return rooms.filter((r) => {
    const c = classes.find((x) => x.id === r.classId);
    const hay = [r.number, `room ${r.number}`, r.name, kindOf(r.kind).label, r.block, r.floor, r.notes, ...r.items.map((i) => i.name),
      ...(c ? [classLabel(c), `${c.grade ?? ""}${c.section ?? ""}`, `${c.grade ?? ""} ${c.section ?? ""}`, `grade ${c.grade ?? ""}`, `class ${classLabel(c)}`] : [])].join(" \n ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Why a room cannot be saved, or "". */
export function roomError(r: Room, rooms: Room[]): string {
  const c = cleanRoom(r);
  if (!c.number) return "Enter the room number";
  if (c.number.length > 20) return "The room number must be at most 20 characters";
  if (rooms.some((x) => x.id !== r.id && x.id !== "" && x.number.toLowerCase() === c.number.toLowerCase())) return `Room ${c.number} is already in the list`;
  // a class's home room not saved as a room yet still holds its number, for every room but that class's own
  const held = rooms.find((x) => x.id === "" && x.classId !== c.classId && x.number.toLowerCase() === c.number.toLowerCase());
  if (held) return `Room ${c.number} is already the home room of class ${held.classId.replace(/^cls_/, "")}`;
  if (c.kind !== "classroom" && !c.name) return `Enter a name for this ${kindOf(c.kind).label.toLowerCase()}`;
  if (c.classId && rooms.some((x) => x.id !== r.id && x.id !== "" && x.classId === c.classId)) return "That class already has a room";
  const names = c.items.map((i) => i.name.toLowerCase());
  if (names.some((n, i) => names.indexOf(n) !== i)) return "The same item is listed twice";
  return "";
}

// ── Blocks and floors ─────────────────────────────────────────────────────────────────────────────────────────────
// `set_blocks/{id}`: a building of the school with its floors, in order from the ground up. A room names its block
// and floor; renaming one here renames it on its rooms.

export type Floor = { id: string; name: string };
export type Block = { id: string; name: string; floors: Floor[]; deleted?: boolean };
let seq = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;
const ORDINAL = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"} floor`;
/** "Ground floor", "1st floor", "2nd floor"… */
export const floorName = (index: number) => (index === 0 ? "Ground floor" : ORDINAL(index));
export const readBlock = (b: Partial<Block> & { id: string }): Block => ({
  id: b.id, name: text(b.name),
  floors: Array.isArray(b.floors) ? b.floors.map((f, i) => ({ id: text(f?.id) || `f${i}`, name: text(f?.name) })).filter((f) => f.name) : [],
});
export const readBlocks = (rows: (Partial<Block> & { id: string })[]) => rows.filter((b) => !b.deleted).map(readBlock).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
export const placeText = (r: Pick<Room, "block" | "floor">) => [r.block, r.floor].filter(Boolean).join(" · ");

/**
 * What saving the edited blocks does: the blocks to write and remove, and the rooms whose block or floor was renamed.
 * `error` says why it cannot be saved (a name missing or used twice, or rooms still in a block or floor being removed).
 */
export function blocksChange(before: Block[], after: Block[], rooms: Room[]) {
  const clean = after.map(readBlock);
  const names = clean.map((b) => b.name.toLowerCase());
  const inPlace = (block: string, floor?: string) => rooms.filter((r) => r.id !== "" && r.block === block && (floor === undefined || r.floor === floor)).length;
  const say = (n: number) => `${n} room${n === 1 ? " is" : "s are"}`;
  let error = "";
  if (after.some((b) => !text(b.name))) error = "Enter a name for every block";
  else if (names.some((n, i) => names.indexOf(n) !== i)) error = "Two blocks have the same name";
  else if (after.some((b) => (b.floors ?? []).some((f) => !text(f.name)))) error = "Enter a name for every floor";
  else for (const b of clean) { const fs = b.floors.map((f) => f.name.toLowerCase()); if (fs.some((n, i) => fs.indexOf(n) !== i)) { error = `${b.name} has the same floor twice`; break; } }
  const removed = before.filter((b) => !clean.some((x) => x.id === b.id));
  const renames: { id: string; patch: { block?: string; floor?: string } }[] = [];
  if (!error) for (const b of removed) { const n = inPlace(b.name); if (n) { error = `${say(n)} in ${b.name}. Move them to another block first.`; break; } }
  if (!error) for (const old of before) {
    const now = clean.find((x) => x.id === old.id);
    if (!now) continue;
    for (const f of old.floors) {
      const kept = now.floors.find((x) => x.id === f.id), n = inPlace(old.name, f.name);
      if (!kept && n) { error = `${say(n)} on the ${f.name} of ${old.name}. Move them first.`; break; }
    }
    if (error) break;
    for (const r of rooms) {
      if (r.id === "" || r.block !== old.name) continue;
      const floor = old.floors.find((f) => f.name === r.floor), kept = floor && now.floors.find((x) => x.id === floor.id);
      const patch: { block?: string; floor?: string } = {};
      if (now.name !== old.name) patch.block = now.name;
      if (kept && kept.name !== r.floor) patch.floor = kept.name;
      if (Object.keys(patch).length) renames.push({ id: r.id, patch });
    }
  }
  const changed = clean.filter((b) => JSON.stringify(before.find((x) => x.id === b.id)) !== JSON.stringify(b));
  return { error, write: error ? [] : changed, remove: error ? [] : removed.map((b) => b.id), renames: error ? [] : renames };
}

// ── A classroom against its class ─────────────────────────────────────────────────────────────────────────────────

/** A class's seat capacity as set in Classes & Sections (0 = not set). */
export const classCapacity = (c?: RoomClass) => whole(c?.capacity);
/**
 * How a classroom's seating stands against its class's capacity: "match", "short" (fewer seats than the class may
 * hold; `by` says how many), "spare" (more seats than the class), "unset" (the room's seats are not entered), or null
 * when there is nothing to compare (no class, or the class has no capacity).
 */
export function seatingCheck(room: Pick<Room, "seats">, cls?: RoomClass): { state: "match" | "short" | "spare" | "unset"; capacity: number; by: number } | null {
  const capacity = classCapacity(cls);
  if (!cls || !capacity) return null;
  if (!room.seats) return { state: "unset", capacity, by: capacity };
  const by = Math.abs(capacity - room.seats);
  return { state: room.seats === capacity ? "match" : room.seats < capacity ? "short" : "spare", capacity, by };
}

// ── Admission seats against the classroom ─────────────────────────────────────────────────────────────────────────

export type ClassRoomSeats = { seats: number; number: string };
/** The classroom of each class, by class id: its room number and its seats (0 = not entered). */
export function roomSeatsByClass(saved: (Partial<Room> & { id: string })[]): Map<string, ClassRoomSeats> {
  const map = new Map<string, ClassRoomSeats>();
  for (const r of saved) { if (r.deleted) continue; const room = readRoom(r); if (room.kind === "classroom" && room.classId) map.set(room.classId, { seats: room.seats, number: room.number }); }
  return map;
}
/**
 * Why a section's admission seats cannot be raised from `current` to `next`: its classroom seats fewer. "" when the
 * change is allowed (no classroom or no seats entered for it, a count the room holds, or a count that is not a raise).
 */
export function seatRaiseError(section: string, next: number, current: number, room?: ClassRoomSeats): string {
  if (!room?.seats || next <= room.seats || next <= current) return "";
  return `Section ${section}: its classroom${room.number ? ` (Room ${room.number})` : ""} seats ${room.seats}. Increase the room's seating in Rooms before raising admission seats above ${room.seats}.`;
}

/**
 * Why a room number cannot be given to a class: in Rooms it is a lab, library, office or other room, or the classroom
 * of another class. "" when it is free to use (not in Rooms, a classroom with no class, or already this class's room).
 */
export function roomNumberError(number: string, classId: string, saved: (Partial<Room> & { id: string })[]): string {
  const key = text(number).toLowerCase();
  if (!key) return "";
  const room = saved.filter((r) => !r.deleted).map(readRoom).find((r) => r.number.toLowerCase() === key);
  if (!room) return "";
  if (room.kind !== "classroom") return `Room ${room.number} is ${room.name ? `${room.name} (${kindOf(room.kind).label.toLowerCase()})` : `a ${kindOf(room.kind).label.toLowerCase()}`} in Rooms. Enter another room number.`;
  if (room.classId && room.classId !== classId) return `Room ${room.number} is already the classroom of class ${room.classId.replace(/^cls_/, "")}. Enter another room number.`;
  return "";
}

/**
 * The room numbers typed when adding rooms: one, or several at once separated by commas ("98, 99, 100"), where a
 * span of whole numbers ("98-100") stands for each number in it. The same number twice is kept once.
 */
export function roomNumbers(typed: string): string[] {
  const out: string[] = [];
  for (const part of typed.split(",").map(text).filter(Boolean)) {
    const span = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    const from = span ? Number(span[1]) : 0, to = span ? Number(span[2]) : 0;
    const list = span && to > from && to - from < 100 ? Array.from({ length: to - from + 1 }, (_, i) => String(from + i)) : [part];
    for (const n of list) if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  }
  return out;
}
