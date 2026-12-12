"use client";
// Settings → Academic → Admission Seats: the seats each section admits up to, grade by grade. A section's seats
// cannot be raised above the seats of its classroom (Rooms): the room's seating is increased first.
import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, DoorOpen, Pencil } from "lucide-react";
import { Badge, Button, Input, LoadingSkeleton, Modal, ProgressBar, useToast } from "@/components/ui";
import { labelToClassId } from "@/lib/academicStreams";
import { useCollection } from "@/lib/useCollection";
import type { StudentRow } from "@/features/admissions/logic";
import type { Application, Offer, Seat } from "@/features/admissions/types";
import { activeStudent, studentClassId } from "@/features/ops/shared";
import { AdmissionSeatSettings } from "./AdmissionSeatSettings";
import { capsError, compareSectionRows, gradeHref, gradeOfLabel, totalCap, type Caps, type SectionRow } from "./gradeSetup";
import { roomSeatsByClass, seatRaiseError, type ClassRoomSeats, type Room } from "./rooms";
import { saveRegularGrade, type ClassLink } from "./saveRegularGrade";

type ClassRow = { id: string; capacity?: number; room?: string };
type SectionSeats = { letter: string; classId: string; seats: number; enrolled: number; room?: ClassRoomSeats };

const letterOf = (label: string) => label.slice(label.lastIndexOf("-") + 1).toUpperCase();
const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");

export function AdmissionSeats({ onOpenRooms }: { onOpenRooms: () => void }) {
  const toast = useToast();
  const sections = useCollection<SectionRow>("set_sections");
  const classes = useCollection<ClassRow>("classes");
  const rooms = useCollection<Partial<Room> & { id: string }>("set_rooms");
  const students = useCollection<StudentRow>("students");
  const seats = useCollection<Seat>("adm_seats");
  const apps = useCollection<Application>("adm_applications");
  const offers = useCollection<Offer>("adm_offers");
  const assignments = useCollection<ClassLink>("assignments");
  const periods = useCollection<ClassLink>("ops_periods");
  const [editing, setEditing] = useState("");

  const roomSeats = useMemo(() => roomSeatsByClass(rooms.rows), [rooms.rows]);
  const enrolled = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of students.rows) if (activeStudent(s)) { const id = studentClassId(s); map.set(id, (map.get(id) ?? 0) + 1); }
    return map;
  }, [students.rows]);

  if (!sections.ready || !classes.ready || !rooms.ready || !students.ready) return <LoadingSkeleton variant="details" label="Loading admission seats…" />;

  const grades = [...sections.rows].sort(compareSectionRows).map((row) => {
    const labels = row.sections ?? [];
    const fallback = Math.max(1, Math.round((Number(row.cap) || 0) / Math.max(1, labels.length)));
    const list: SectionSeats[] = labels.map((label) => {
      const classId = labelToClassId(label);
      return { letter: letterOf(label), classId, seats: Number(classes.rows.find((c) => c.id === classId)?.capacity) || fallback, enrolled: enrolled.get(classId) ?? 0, room: roomSeats.get(classId) };
    });
    return { row, list, seats: list.reduce((n, s) => n + s.seats, 0), enrolled: list.reduce((n, s) => n + s.enrolled, 0) };
  });
  const total = grades.reduce((n, g) => n + g.seats, 0), taken = grades.reduce((n, g) => n + g.enrolled, 0);
  const over = grades.flatMap((g) => g.list.filter((s) => s.room?.seats && s.seats > s.room.seats).map((s) => `${gradeOfLabel(g.row.grade)}-${s.letter}`));
  const saveReady = seats.ready && apps.ready && offers.ready && assignments.ready && periods.ready;
  const open = grades.find((g) => g.row.id === editing);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Admission seats", total], ["Enrolled", taken], ["Free seats", Math.max(0, total - taken)]].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-outline-variant/60 p-4"><div className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">{label}</div><div className="mt-1 text-2xl font-semibold">{value}</div></div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-info-container/50 p-4 text-sm">
        <DoorOpen size={18} className="shrink-0 text-secondary" />
        <p className="min-w-0 flex-1">A section cannot admit more students than its classroom seats. To raise a section&apos;s admission seats above its room&apos;s seating, increase the room&apos;s seating first.</p>
        <Button size="sm" variant="outline" onClick={onOpenRooms}>Open Rooms</Button>
      </div>

      {over.length > 0 && <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-container/60 p-3 text-sm text-warning"><AlertTriangle size={16} className="mt-0.5 shrink-0" />More admission seats than the classroom seats: {over.join(", ")}. Lower the admission seats or increase the room&apos;s seating.</p>}

      {grades.length === 0 ? <p className="rounded-lg border border-dashed border-outline-variant p-4 text-center text-on-surface-variant">No grades set up yet. Add a grade in Rooms &amp; Classes to set its seats.</p> : (
        <div className="overflow-x-auto rounded-lg border border-outline-variant/60"><table className="w-full text-left">
          <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Grade</th><th className="p-3">Section · admission seats · classroom seats</th><th className="p-3">Enrolled / seats</th><th className="p-3" /></tr></thead>
          <tbody>{grades.map(({ row, list, seats: cap, enrolled: n }) => {
            const title = row.grade + (row.streamId ? ` · ${row.stream}` : ""), percent = cap ? Math.min(100, (n / cap) * 100) : 0;
            return (
              <tr key={row.id} aria-label={`${title} seats`} className="border-t border-outline-variant/50 align-top">
                <td className="p-3 font-semibold">{row.grade}{row.streamId && <div className="text-xs font-normal text-outline">{row.stream}</div>}</td>
                <td className="p-3"><div className="flex flex-wrap gap-1.5">{list.map((s) => (
                  <span key={s.letter} className="rounded border border-outline-variant/60 bg-surface-container-low px-2 py-1 text-xs">
                    <b>{s.letter}</b> · {s.seats} seats · {s.room?.seats ? <span className={s.seats > s.room.seats ? "font-semibold text-warning" : "text-on-surface-variant"}>room seats {s.room.seats}</span> : <span className="text-outline">room seating not entered</span>}
                  </span>))}</div></td>
                <td className="w-44 p-3"><div className="font-mono text-sm">{n} / {cap}</div><ProgressBar value={percent} tone={percent >= 100 ? "warning" : "brand"} /></td>
                <td className="p-3 text-right">{row.streamId
                  ? <Link href={gradeHref(row.id)} className="text-sm font-semibold text-secondary hover:underline">Open department</Link>
                  : <Button size="sm" variant="outline" aria-label={`Edit seats of ${title}`} onClick={() => setEditing(row.id)}><Pencil size={14} />Edit seats</Button>}</td>
              </tr>);
          })}</tbody>
        </table></div>
      )}

      <AdmissionSeatSettings />

      {open && <SeatsModal title={open.row.grade} list={open.list} ready={saveReady} onClose={() => setEditing("")} onOpenRooms={() => { setEditing(""); onOpenRooms(); }}
        onSave={async (caps) => {
          await saveRegularGrade({ grade: gradeOfLabel(open.row.grade), streamId: "", letters: open.list.map((s) => s.letter), caps, subjects: [] }, {
            students: students.rows, seats: seats.rows, applications: apps.rows, offers: offers.rows,
            assignments: assignments.rows, periods: periods.rows, rooms: rooms.rows,
          }, open.row);
          toast("Admission seats saved");
          setEditing("");
        }} />}
    </div>
  );
}

function SeatsModal({ title, list, ready, onClose, onOpenRooms, onSave }: { title: string; list: SectionSeats[]; ready: boolean; onClose: () => void; onOpenRooms: () => void; onSave: (caps: Caps) => Promise<void> }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(list.map((s) => [s.letter, String(s.seats)])));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const letters = list.map((s) => s.letter);
  const caps: Caps = Object.fromEntries(list.map((s) => [s.letter, Number(draft[s.letter])]));
  const blocked = (s: SectionSeats) => seatRaiseError(s.letter, caps[s.letter] || 0, s.seats, s.room);
  const needsRoom = list.some((s) => blocked(s));

  async function save() {
    if (busy) return;
    const problem = list.some((s) => !/^\d+$/.test((draft[s.letter] ?? "").trim())) ? "Enter a whole number of seats for every section." : capsError(letters, caps)
      || list.map((s) => (caps[s.letter]! < s.enrolled ? `Section ${s.letter} cannot have fewer seats than its ${s.enrolled} enrolled students.` : blocked(s))).find(Boolean) || "";
    if (problem) return setError(problem);
    if (!ready) return setError("Wait for admissions and timetable data to load, then save again.");
    setError(""); setBusy(true);
    try { await onSave(caps); } catch (cause) { setError(`Could not save: ${errText(cause)}`); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} title="Edit admission seats" subtitle={title}
      footer={<>{needsRoom && <Button variant="outline" disabled={busy} onClick={onOpenRooms}>Open Rooms</Button>}<Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save seats"}</Button></>}>
      <fieldset disabled={busy} className="space-y-4">
        <ul className="space-y-3">{list.map((s) => {
          const stop = blocked(s);
          return (
            <li key={s.letter}>
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-10 shrink-0 place-items-center rounded border border-secondary bg-info-container text-sm font-medium text-secondary">{s.letter}</span>
                <Input type="number" min={1} aria-label={`Admission seats for section ${s.letter}`} className="!w-28" value={draft[s.letter] ?? ""} onChange={(e) => { setDraft({ ...draft, [s.letter]: e.target.value }); setError(""); }} />
                <span className="text-xs text-on-surface-variant">{s.enrolled} enrolled · {s.room?.seats ? `classroom${s.room.number ? ` (Room ${s.room.number})` : ""} seats ${s.room.seats}` : "classroom seating not entered"}</span>
                {s.room?.seats ? <Badge tone={stop ? "warning" : "neutral"}>max {Math.max(s.room.seats, s.seats)}</Badge> : null}
              </div>
              {stop && <p className="mt-1 pl-[52px] text-xs text-warning">Increase the room&apos;s seating in Rooms first.</p>}
            </li>);
        })}</ul>
        <p className="text-sm text-on-surface-variant">{totalCap(letters, caps)} admission seats in {title}. Admissions fill the grade up to this total.</p>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
      </fieldset>
    </Modal>
  );
}
