"use client";

import { useState } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { Button, Field, Modal, Select, useToast } from "@/components/ui";
import { placeText, type Room } from "@/features/settings/rooms";
import { classTitle } from "./classDetails";
import type { ClassRow } from "./logic";

/**
 * The class's classroom, chosen from the free classrooms of Settings → Rooms (rooms are added there, so a number is
 * never typed here and cannot clash with a lab, the library or another class's room). `onSave("")` leaves the class
 * without a room.
 */
export function ClassRoomAssignment({ cls, rooms, onSave }: { cls: ClassRow; rooms: Room[]; onSave: (roomId: string) => Promise<unknown> }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const current = rooms.find((room) => room.kind === "classroom" && room.classId === cls.id);
  const [choice, setChoice] = useState("");
  const free = rooms.filter((room) => room.kind === "classroom" && (!room.classId || room.id === current?.id))
    .sort((a, b) => placeText(a).localeCompare(placeText(b), undefined, { numeric: true }) || a.number.localeCompare(b.number, undefined, { numeric: true }));
  const chosen = free.find((room) => room.id === choice);
  const capacity = Number(cls.capacity) || 0;
  const open = () => { setChoice(current?.id ?? ""); setError(""); setEditing(true); };
  const close = () => { if (!saving) setEditing(false); };
  async function save() {
    if (saving || choice === (current?.id ?? "")) return;
    setSaving(true); setError("");
    try {
      await onSave(choice);
      setEditing(false);
      toast(chosen ? `Room ${chosen.number} is now the classroom` : "Class left without a room");
    } catch { setError("Could not save the room. Try again."); }
    finally { setSaving(false); }
  }
  const has = !!(current || cls.room);
  return <>
    <Button variant="outline" size="sm" onClick={open}><MapPin size={14} aria-hidden="true" />{has ? "Change room" : "Assign room"}</Button>
    <Modal open={editing} onClose={close} title={has ? "Change room" : "Assign room"} subtitle={classTitle(cls)} footer={<>
      <Button variant="ghost" disabled={saving} onClick={close}>Cancel</Button>
      <Button disabled={saving || choice === (current?.id ?? "")} onClick={save}>{saving ? "Saving…" : "Save room"}</Button>
    </>}>
      <Field label="Classroom" error={error} hint={free.length ? "The free classrooms of the school, and this class's own room." : "No free classroom. Add one in Rooms first."}>
        <Select value={choice} disabled={saving} onChange={(event) => { setChoice(event.target.value); setError(""); }}>
          <option value="">No room</option>
          {free.map((room) => <option key={room.id} value={room.id}>Room {room.number}{placeText(room) ? ` · ${placeText(room)}` : ""}{room.seats ? ` · ${room.seats} seats` : ""}</option>)}
        </Select>
      </Field>
      {chosen && chosen.seats > 0 && capacity > chosen.seats && <p role="status" className="mt-3 rounded-lg bg-warning-container/60 px-3 py-2 text-sm text-warning">Room {chosen.number} seats {chosen.seats}, fewer than the class&apos;s {capacity} admission seats.</p>}
      <p className="mt-3 text-xs text-on-surface-variant">A room that is not in the list is added in <Link href="/settings?section=capacity" className="font-semibold text-secondary hover:underline">Settings · Rooms</Link>, with its block, floor, benches, tables and property.</p>
    </Modal>
  </>;
}
