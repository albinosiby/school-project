"use client";
// Settings → Rooms & Classes → Rooms: every room of the school in one searchable list (see rooms.ts).
import { useMemo, useState } from "react";
import { AlertTriangle, Armchair, Building2, Check, DoorOpen, Layers, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Badge, Button, Field, Input, LoadingSkeleton, Modal, ProgressBar, Select, Textarea, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { compareGrades } from "@/lib/academicStreams";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { currentLessons, currentPeriodClock, type ClassActivityConfig } from "@/features/ops/classActivity";
import { periodClass, type Period, type Substitution } from "@/features/ops/logic";
import {
  allRooms, blocksChange, classCapacity, classLabel, cleanRoom, floorName, ITEM_SUGGESTIONS, kindOf, newId, placeText, readBlocks, readRoom, ROOM_KINDS, roomError, roomNumbers, roomTitle, searchRooms, seatingCheck,
  type Block, type Room, type RoomClass, type RoomKind,
} from "./rooms";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
const TONE: Record<RoomKind, string> = {
  classroom: "bg-info-container text-secondary", lab: "bg-[#EDE5FF] text-[#6D3FD6]", library: "bg-success-container text-success", office: "bg-warning-container text-warning",
  staff: "bg-surface-container text-on-surface", hall: "bg-error-container text-on-error-container", store: "bg-surface-container text-on-surface-variant", other: "bg-surface-container text-on-surface-variant",
};
const blank = (kind: RoomKind = "classroom"): Room => readRoom({ id: "", kind });
const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

export function RoomsManager({ search = "" }: { search?: string }) {
  const col = useCollection<Room>("set_rooms");
  const classes = useCollection<RoomClass>("classes");
  const blockCol = useCollection<Block>("set_blocks");
  const students = useCollection<{ id: string; classId?: string; status?: string; deleted?: boolean }>("students");
  // what the timetable has in each room this period
  const periods = useCollection<Period>("ops_periods");
  const substitutions = useCollection<Substitution>("ops_substitutions");
  const staff = useCollection<{ id: string; name: string }>("staff");
  const config = useCollection<ClassActivityConfig>("set_config");
  const now = useNow();
  const clock = useMemo(() => currentPeriodClock(now, config.rows.find((row) => row.id === "bell"), config.rows.find((row) => row.id === "regional")), [now, config.rows]);
  const [where, setWhere] = useState("");
  const [floor, setFloor] = useState("");
  /** the properties the list is narrowed to: an item's name (lower case) and the least count a room must have */
  const [wants, setWants] = useState<{ key: string; min: number }[]>([]);
  /** a room must have every chosen property (true), or any one of them */
  const [every, setEvery] = useState(false);
  const [managing, setManaging] = useState(false);
  const toast = useToast();
  const [query, setQuery] = useState(search);
  const [kind, setKind] = useState<RoomKind | "all">("all");
  const [freeOnly, setFreeOnly] = useState(false);
  const [form, setForm] = useState<Room | null>(null);
  /** the class the room being edited had when the form opened */
  const [was, setWas] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Room | null>(null);

  const liveClasses = useMemo(() => classes.rows.filter((c) => !c.deleted).sort((a, b) => compareGrades(String(a.grade ?? ""), String(b.grade ?? "")) || String(a.section ?? "").localeCompare(String(b.section ?? ""))), [classes.rows]);
  const rooms = useMemo(() => allRooms(col.rows, liveClasses), [col.rows, liveClasses]);
  const blocks = useMemo(() => readBlocks(blockCol.rows), [blockCol.rows]);
  /** the active students of each class: the seats taken in its classroom */
  const enrolled = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of students.rows) if (st.status === "Active" && !st.deleted && st.classId) map.set(st.classId, (map.get(st.classId) ?? 0) + 1);
    return map;
  }, [students.rows]);
  /** room number (lower case) → the lessons there this period: a period's own room, else the class's home room */
  const nowIn = useMemo(() => {
    const map = new Map<string, { classId: string; subject: string; teacher: string }[]>();
    if (clock.state !== "period") return map;
    const lessons = currentLessons(clock, periods.rows, substitutions.rows, staff.rows);
    const seen = new Set<string>();
    for (const row of periods.rows) {
      if (row.day !== clock.day || Number(row.period) !== clock.period) continue;
      const classId = periodClass(row);
      if (seen.has(classId)) continue;
      seen.add(classId);
      const place = (String(row.room ?? "").trim() || String(liveClasses.find((c) => c.id === classId)?.room ?? "").trim()).toLowerCase();
      if (!place) continue;
      const lesson = lessons.get(classId);
      map.set(place, [...(map.get(place) ?? []), { classId, subject: lesson?.conflict ? "Timetable conflict" : lesson?.subject || row.subject, teacher: lesson?.conflict ? "" : lesson?.teacher || row.teacher }]);
    }
    return map;
  }, [clock, periods.rows, substitutions.rows, staff.rows, liveClasses]);
  if (!col.ready || !classes.ready || !blockCol.ready) return <LoadingSkeleton variant="table" label="Loading the rooms…" />;

  const found = searchRooms(rooms, liveClasses, query);
  const floors = blocks.find((b) => b.name === where)?.floors ?? [];
  const inPlace = (where ? found.filter((r) => r.block === where) : found).filter((r) => !floor || r.floor === floor);
  // every property in the rooms in view: how many there are, and in how many rooms
  const property = new Map<string, { name: string; qty: number; rooms: number }>();
  for (const r of inPlace) for (const i of r.items) { const key = i.name.toLowerCase(), p = property.get(key) ?? { name: i.name, qty: 0, rooms: 0 }; p.qty += i.qty || 1; p.rooms += 1; property.set(key, p); }
  const properties = [...property.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  const qtyOf = (r: Room, key: string) => r.items.filter((i) => i.name.toLowerCase() === key).reduce((n, i) => n + (i.qty || 1), 0);
  const has = (r: Room, w: { key: string; min: number }) => qtyOf(r, w.key) >= Math.max(1, w.min);
  const placed = wants.length ? inPlace.filter((r) => (every ? wants.every((w) => has(r, w)) : wants.some((w) => has(r, w)))) : inPlace;
  const wanted = (name: string) => wants.some((w) => w.key === name.toLowerCase());
  const isFree = (r: Room) => r.kind === "classroom" && !r.classId;
  const shown = (kind === "all" ? placed : placed.filter((r) => r.kind === kind)).filter((r) => !freeOnly || isFree(r));
  const count = (k: RoomKind) => placed.filter((r) => r.kind === k).length;
  const seats = rooms.reduce((n, r) => n + r.seats, 0);
  const classSeats = rooms.filter((r) => r.classId).reduce((n, r) => n + r.seats, 0);
  const taken = rooms.filter((r) => r.classId).reduce((n, r) => n + (enrolled.get(r.classId) ?? 0), 0);
  const without = liveClasses.filter((c) => !rooms.some((r) => r.classId === c.id));
  const capacityOf = (classId: string) => classCapacity(liveClasses.find((c) => c.id === classId));
  // a classroom whose seats are not entered yet starts from its class's capacity
  const open = (r: Room) => { setForm(r.id === "" && !r.seats ? { ...r, seats: capacityOf(r.classId) } : r); setWas(r.classId); setProblem(""); };
  const short = rooms.filter((r) => seatingCheck(r, liveClasses.find((c) => c.id === r.classId))?.state === "short").length;
  const edit = (patch: Partial<Room>) => { setForm((f) => (f ? { ...f, ...patch } : f)); setProblem(""); };
  const freeClasses = (r: Room) => liveClasses.filter((c) => c.id === r.classId || !rooms.some((x) => x.id !== "" && x.id !== r.id && x.classId === c.id));

  // shown while the number is typed: the room that already has it (a class's own unsaved home room is the room being saved)
  // a new room may be typed as several numbers at once ("98, 99, 100" or "98-100"): the same room added for each
  const adding = !!form && form.id === "" && !was;
  const numbers = !form ? [] : adding ? roomNumbers(form.number) : [form.number.trim().replace(/\s+/g, " ")].filter(Boolean);
  const numberTaken = form ? rooms.find((x) => numbers.some((n) => x.number.toLowerCase() === n.toLowerCase()) && (x.id === "" ? x.classId !== form.classId : x.id !== form.id)) : undefined;

  const save = async () => {
    if (!form) return;
    if (numbers.length > 1) {
      if (form.kind === "classroom" && form.classId) return setProblem("A class sits in one room. Enter one room number, or choose No class to add them as free rooms.");
      const wrong = numbers.map((number) => roomError({ ...form, number }, rooms)).find(Boolean);
      if (wrong) return setProblem(wrong);
      setBusy(true);
      try {
        for (const number of numbers) await col.create(cleanRoom({ ...form, number }) as Room);
        toast(`${numbers.length} rooms added: ${numbers.join(", ")}`);
        setForm(null);
      } catch (cause) { setProblem("Could not save: " + errText(cause)); } finally { setBusy(false); }
      return;
    }
    const one = adding && numbers[0] ? { ...form, number: numbers[0] } : form;
    const error = roomError(one, rooms);
    if (error) return setProblem(error);
    const doc = cleanRoom(one);
    setBusy(true);
    try {
      if (form.id) await col.update(form.id, doc); else await col.create(doc as Room);
      // keep the class's home room (the timetable and the apps read it) in step
      if (was && was !== doc.classId && liveClasses.some((c) => c.id === was)) await classes.update(was, { room: "" });
      const now = liveClasses.find((c) => c.id === doc.classId);
      if (now && (now.room ?? "").trim() !== doc.number) await classes.update(now.id, { room: doc.number });
      toast(`Room ${doc.number} ${form.id ? "saved" : "added"}`);
      setForm(null);
    } catch (cause) { setProblem("Could not save: " + errText(cause)); } finally { setBusy(false); }
  };
  const remove = async (r: Room) => {
    setBusy(true);
    try {
      if (r.id) await col.remove(r.id);
      if (r.classId && liveClasses.some((c) => c.id === r.classId)) await classes.update(r.classId, { room: "" });
      toast(`Room ${r.number} removed`);
      setRemoving(null);
    } catch (cause) { toast("Could not remove: " + errText(cause), "error"); } finally { setBusy(false); }
  };

  const figure = (label: string, value: React.ReactNode, sub?: string) => <div className="rounded-lg bg-surface-container-low px-4 py-3">
    <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">{label}</p><p className="text-2xl font-bold">{value}</p>{sub && <p className="text-xs text-on-surface-variant">{sub}</p>}</div>;

  return <div className="space-y-4">
    <div aria-label="Rooms summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {figure("Rooms", rooms.length)}
      {figure("Classrooms", rooms.filter((r) => r.kind === "classroom").length, without.length ? `${without.length} class${without.length === 1 ? "" : "es"} without a room` : "Every class has a room")}
      {figure("Classroom seats occupied", students.ready ? `${taken} / ${classSeats}` : "…", classSeats ? `${Math.round((taken / classSeats) * 100)}% of the classroom seats` : "Enter the classrooms' seats")}
      {figure("Seating capacity", seats, short ? `${short} classroom${short === 1 ? " has" : "s have"} fewer seats than the class` : "all rooms together")}
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-64 flex-1"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-outline" />
        <Input aria-label="Search rooms" className="pl-9" placeholder="Search by room number, class (10-A), name or item…" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      {blocks.length > 0 && <div className="w-44 shrink-0"><Select aria-label="Block" value={where} onChange={(e) => { setWhere(e.target.value); setFloor(""); }}>
        <option value="">All blocks</option>{blocks.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}</Select></div>}
      {floors.length > 0 && <div className="w-44 shrink-0"><Select aria-label="Floor" value={floor} onChange={(e) => setFloor(e.target.value)}>
        <option value="">All floors</option>{floors.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}</Select></div>}
      {(properties.length > 0 || wants.length > 0) && <div className="w-56 shrink-0"><Select aria-label="Filter by property" value="" onChange={(e) => { const key = e.target.value; if (key && !wants.some((w) => w.key === key)) setWants([...wants, { key, min: 1 }]); }}>
        <option value="">{wants.length ? "Add another property…" : "Filter by property…"}</option>{properties.filter(([key]) => !wants.some((w) => w.key === key)).map(([key, p]) => <option key={key} value={key}>{p.name} · {p.qty} in {p.rooms} room{p.rooms === 1 ? "" : "s"}</option>)}</Select></div>}
      <Button variant="outline" onClick={() => setManaging(true)}><Building2 size={16} />Blocks &amp; floors</Button>
      <Button onClick={() => open({ ...blank(kind === "all" ? "classroom" : kind), block: where, floor })}><Plus size={16} />Add room</Button>
    </div>
    {wants.length > 0 && <div role="group" aria-label="Property filter" className="flex flex-wrap items-center gap-2 rounded-lg bg-info-container/50 px-3 py-2 text-sm">
      <span className="text-on-surface-variant">Rooms with</span>
      {wants.map((w, n) => { const p = property.get(w.key), name = p?.name ?? w.key, match = inPlace.filter((r) => has(r, w)).length; return (
        <span key={w.key} className="flex items-center gap-1.5">
          {n > 0 && <span className="text-xs font-semibold uppercase text-on-surface-variant">{every ? "and" : "or"}</span>}
          <span className="flex items-center gap-1.5 rounded-full border border-secondary/40 bg-surface-container-lowest py-0.5 pl-3 pr-1">
            <b>{name}</b><span className="text-xs text-on-surface-variant">at least</span>
            <input type="number" min={1} aria-label={`At least how many ${name}`} value={w.min || ""} onChange={(e) => setWants(wants.map((x) => (x.key === w.key ? { ...x, min: num(e.target.value) } : x)))}
              className="w-14 rounded border border-outline-variant bg-transparent px-1.5 py-0.5 text-center font-mono text-sm" />
            <span className="text-xs text-on-surface-variant">· {match} room{match === 1 ? "" : "s"}</span>
            <button type="button" aria-label={`Remove ${name} from the filter`} className="grid size-6 cursor-pointer place-items-center rounded-full hover:bg-surface-container" onClick={() => setWants(wants.filter((x) => x.key !== w.key))}><X size={13} /></button>
          </span>
        </span>); })}
      {wants.length > 1 && <Select aria-label="Match" className="!w-40 !py-1" value={every ? "all" : "any"} onChange={(e) => setEvery(e.target.value === "all")}><option value="any">Any of these</option><option value="all">All of these</option></Select>}
      <span className="font-semibold">{placed.length} room{placed.length === 1 ? "" : "s"} found</span>
      <button type="button" className="cursor-pointer font-semibold text-secondary underline" onClick={() => setWants([])}>Clear</button></div>}


    <p aria-label="Current period" className="text-sm text-on-surface-variant">Now: <b className="text-on-surface">{clock.label}</b>{clock.from && clock.to ? ` · ${clock.from}–${clock.to}` : ""}{clock.state === "period" ? ". Each room shows its lesson from the timetable." : ""}</p>
    <div role="group" aria-label="Room type" className="flex flex-wrap gap-1.5">
      {[{ id: "all" as const, label: "All", n: placed.length }, ...ROOM_KINDS.map((k) => ({ id: k.id, label: k.plural, n: count(k.id) })).filter((k) => k.n > 0 || k.id === kind)].map((k) =>
        <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}
          className={cn("cursor-pointer rounded-full border px-3 py-1 text-sm", kind === k.id ? "border-secondary bg-info-container font-semibold text-secondary" : "border-outline-variant text-on-surface-variant hover:bg-surface-container-low")}>
          {k.label} <span className="text-xs">{k.n}</span></button>)}
      {(placed.some(isFree) || freeOnly) && <button type="button" aria-pressed={freeOnly} onClick={() => setFreeOnly(!freeOnly)}
        className={cn("cursor-pointer rounded-full border px-3 py-1 text-sm", freeOnly ? "border-success bg-success-container font-semibold text-success" : "border-outline-variant text-on-surface-variant hover:bg-surface-container-low")}>
        Free classrooms <span className="text-xs">{placed.filter(isFree).length}</span></button>}
    </div>

    {!rooms.length && <div className="rounded-xl border border-dashed border-outline-variant p-8 text-center">
      <DoorOpen size={28} className="mx-auto text-outline" /><p className="mt-2 font-medium">No rooms yet</p>
      <p className="mt-1 text-sm text-on-surface-variant">Add the classrooms, labs, library, offices and every other room of the school, each with its room number.</p></div>}
    {rooms.length > 0 && !shown.length && <p className="rounded-xl border border-dashed border-outline-variant p-6 text-center text-sm text-on-surface-variant">No room matches{query ? ` “${query}”` : ""}.</p>}

    <ul aria-label="Rooms" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{shown.map((r) => {
      const c = liveClasses.find((x) => x.id === r.classId);
      return <li key={r.id || `class:${r.classId}`} aria-label={`Room ${r.number}`} className="flex flex-col rounded-xl border border-outline-variant/60 p-4">
        <div className="flex items-start gap-3">
          <span className={cn("grid min-h-12 min-w-12 shrink-0 place-items-center rounded-lg px-2 text-center font-mono text-sm font-bold", TONE[r.kind])}>{r.number}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{roomTitle(r, liveClasses)}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant"><Badge>{kindOf(r.kind).label}</Badge>{c && r.name && <span>Class {classLabel(c)}</span>}{placeText(r) && <span>· {placeText(r)}</span>}</p>
          </div>
          <Button size="sm" variant="ghost" aria-label={`Edit room ${r.number}`} onClick={() => open(r)}><Pencil size={14} /></Button>
          <Button size="sm" variant="ghost" aria-label={`Remove room ${r.number}`} onClick={() => setRemoving(r)}><Trash2 size={14} className="text-error" /></Button>
        </div>
        {clock.state === "period" && (() => { const here = nowIn.get(r.number.toLowerCase()) ?? []; return (
          <p aria-label="This period" className={cn("mt-3 rounded-lg px-3 py-2 text-xs", here.length ? "bg-info-container/60" : "bg-surface-container-low text-on-surface-variant")}>
            <b>{clock.label}:</b> {here.length ? here.map((l) => `${classLabel(liveClasses.find((x) => x.id === l.classId)) || l.classId.replace(/^cls_/, "")} · ${l.subject}${l.teacher ? ` · ${l.teacher}` : ""}`).join(" / ") : "no lesson here"}</p>); })()}
        {r.kind === "classroom" && !r.classId && <p className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-success-container/50 px-3 py-2 text-xs text-success">Free room: no class sits here.<button type="button" aria-label={`Connect room ${r.number} to a class`} className="cursor-pointer font-semibold underline" onClick={() => open(r)}>Connect to a class</button></p>}
        {r.id === "" ? <p className="mt-3 rounded-lg bg-warning-container/50 px-3 py-2 text-xs text-warning">Details not added yet. <button type="button" className="cursor-pointer font-semibold underline" onClick={() => open(r)}>Add benches, seats and property</button></p>
          : <dl className="mt-3 grid grid-cols-3 gap-2 text-center">{([["Benches", r.benches], ["Tables", r.tables], ["Seats", r.seats]] as const).map(([label, value]) =>
            <div key={label} className="rounded-lg bg-surface-container-low py-1.5"><dd className="font-mono font-bold">{value || "—"}</dd><dt className="text-[11px] text-on-surface-variant">{label}</dt></div>)}</dl>}
        {c && students.ready && (() => {
          const n = enrolled.get(c.id) ?? 0, of = r.seats || classCapacity(c), percent = of ? Math.min(100, (n / of) * 100) : 0;
          return <div aria-label="Seats occupied" className="mt-3">
            <p className="flex items-baseline justify-between text-xs"><span className="text-on-surface-variant">Occupied</span>
              <span><b className="font-mono">{n}</b>{of ? <> of {of} seats · {of - n >= 0 ? `${of - n} free` : `${n - of} over`}</> : <> students</>}</span></p>
            {of > 0 && <ProgressBar value={percent} tone={n > of ? "danger" : percent >= 90 ? "warning" : "brand"} />}
          </div>;
        })()}
        {(() => {
          const check = r.id === "" ? null : seatingCheck(r, c);
          if (!check) return null;
          const ok = check.state === "match" || check.state === "spare";
          return <p aria-label="Seating against the class" className={cn("mt-2 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs", ok ? "bg-success-container/50 text-success" : "bg-warning-container/50 text-warning")}>
            {ok ? <Check size={13} /> : <AlertTriangle size={13} />}
            {check.state === "match" && `Seats match the class capacity (${check.capacity})`}
            {check.state === "spare" && `${check.by} more seat${check.by === 1 ? "" : "s"} than the class capacity (${check.capacity})`}
            {check.state === "short" && `${check.by} seat${check.by === 1 ? "" : "s"} short: the class capacity is ${check.capacity}`}
            {check.state === "unset" && `Seats not entered: the class capacity is ${check.capacity}`}
          </p>;
        })()}
        {r.items.length > 0 && <ul aria-label="Property" className="mt-3 flex flex-wrap gap-1.5">{r.items.map((i) =>
          <li key={i.name} className={cn("rounded-full px-2.5 py-0.5 text-xs", wanted(i.name) ? "bg-info-container font-semibold text-secondary" : "bg-surface-container")}>{i.name}{(i.qty > 1 || wanted(i.name)) && <b className="ml-1">×{i.qty || 1}</b>}</li>)}</ul>}
        {r.notes && <p className="mt-2 text-xs text-on-surface-variant">{r.notes}</p>}
      </li>;
    })}</ul>

    <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? `Room ${form.number}` : "Add room"} subtitle="Its number, what it is, and what is in it" width="max-w-2xl"
      footer={<><Button variant="ghost" disabled={busy} onClick={() => setForm(null)}>Cancel</Button><Button disabled={busy || !!numberTaken} onClick={save}>{busy ? "Saving…" : numbers.length > 1 ? `Add ${numbers.length} rooms` : "Save room"}</Button></>}>
      {form && <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type"><Select value={form.kind} onChange={(e) => edit({ kind: e.target.value as RoomKind })}>{ROOM_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select></Field>
          <Field label="Room number" required error={numberTaken ? `Room ${numberTaken.number} already exists: ${roomTitle(numberTaken, liveClasses)}${placeText(numberTaken) ? ` · ${placeText(numberTaken)}` : ""}` : undefined}
            hint={numbers.length > 1 && !numberTaken ? `${numbers.length} rooms will be added with these details: ${numbers.join(", ")}` : numbers.length === 1 && !numberTaken ? "This room number is free" : adding ? "For several rooms at once: 98, 99, 100 or 98-100" : undefined}><Input placeholder={adding ? "e.g. 204, or 98, 99, 100" : "e.g. 204"} aria-invalid={!!numberTaken} value={form.number} onChange={(e) => edit({ number: e.target.value })} /></Field>
          <Field label="Name" required={form.kind !== "classroom"} hint={form.kind === "classroom" ? "Optional" : undefined}><Input placeholder={kindOf(form.kind).hint} value={form.name} onChange={(e) => edit({ name: e.target.value })} /></Field>
          {form.kind === "classroom" && <Field label="Home room of class" hint={freeClasses(form).length ? "The class that sits here. Leave it free to connect a new section later." : "Every class has a room. Keep this room free and connect a new section to it later."}><Select value={form.classId} onChange={(e) => edit({ classId: e.target.value, ...(!form.seats || form.seats === capacityOf(form.classId) ? { seats: capacityOf(e.target.value) || form.seats } : {}) })}>
            <option value="">No class (free room)</option>{freeClasses(form).map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</Select></Field>}
          <Field label="Block" hint={blocks.length ? "Optional" : "Add blocks with Blocks & floors"}><Select value={form.block} onChange={(e) => edit({ block: e.target.value, floor: "" })}>
            <option value="">No block</option>{blocks.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            {form.block && !blocks.some((b) => b.name === form.block) && <option value={form.block}>{form.block}</option>}</Select></Field>
          <Field label="Floor" hint="Optional"><Select value={form.floor} disabled={!form.block} onChange={(e) => edit({ floor: e.target.value })}>
            <option value="">{form.block ? "No floor" : "Choose a block first"}</option>{(blocks.find((b) => b.name === form.block)?.floors ?? []).map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
            {form.floor && !(blocks.find((b) => b.name === form.block)?.floors ?? []).some((f) => f.name === form.floor) && <option value={form.floor}>{form.floor}</option>}</Select></Field>
        </div>
        <fieldset className="rounded-lg border border-outline-variant/60 p-3"><legend className="flex items-center gap-1.5 px-1 text-sm font-semibold"><Armchair size={14} />Seating</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Benches"><Input type="number" min={0} value={form.benches || ""} onChange={(e) => edit({ benches: num(e.target.value) })} /></Field>
            <Field label="Tables"><Input type="number" min={0} value={form.tables || ""} onChange={(e) => edit({ tables: num(e.target.value) })} /></Field>
            <Field label="Seating capacity"><Input type="number" min={0} value={form.seats || ""} onChange={(e) => edit({ seats: num(e.target.value) })} /></Field>
          </div>
          {form.kind === "classroom" && (() => {
            const cls = liveClasses.find((c) => c.id === form.classId), check = seatingCheck(form, cls);
            if (!check) return cls ? <p className="mt-2 text-xs text-on-surface-variant">Class {classLabel(cls)} has no seat capacity set in Classes &amp; Sections.</p> : null;
            return <p role="status" className={cn("mt-2 flex flex-wrap items-center gap-2 text-xs", check.state === "short" || check.state === "unset" ? "text-warning" : "text-success")}>
              {check.state === "match" ? `Matches the capacity of class ${classLabel(cls)} (${check.capacity}).`
                : check.state === "spare" ? `Class ${classLabel(cls)} has a capacity of ${check.capacity}: this room seats ${check.by} more.`
                : check.state === "short" ? `Class ${classLabel(cls)} has a capacity of ${check.capacity}: this room is ${check.by} seat${check.by === 1 ? "" : "s"} short.`
                : `Class ${classLabel(cls)} has a capacity of ${check.capacity}.`}
              {check.state !== "match" && <button type="button" className="cursor-pointer font-semibold text-secondary underline" onClick={() => edit({ seats: check.capacity })}>Use {check.capacity}</button>}
            </p>;
          })()}</fieldset>
        <fieldset className="rounded-lg border border-outline-variant/60 p-3"><legend className="px-1 text-sm font-semibold">Property in the room</legend>
          <datalist id="room-items">{ITEM_SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
          <ul className="space-y-2">{form.items.map((item, i) => <li key={i} className="flex items-center gap-2">
            <Input aria-label={`Item ${i + 1}`} list="room-items" placeholder="e.g. Projector" value={item.name} onChange={(e) => edit({ items: form.items.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} />
            <Input aria-label={`Item ${i + 1} count`} type="number" min={1} className="w-24" value={item.qty || ""} onChange={(e) => edit({ items: form.items.map((x, n) => (n === i ? { ...x, qty: num(e.target.value) } : x)) })} />
            <Button size="sm" variant="ghost" aria-label={`Remove item ${i + 1}`} onClick={() => edit({ items: form.items.filter((_, n) => n !== i) })}><X size={14} /></Button></li>)}</ul>
          {!form.items.length && <p className="text-sm text-on-surface-variant">Nothing listed. Add things like a projector, fans, cupboards or computers, with how many.</p>}
          <Button size="sm" variant="outline" className="mt-2" onClick={() => edit({ items: [...form.items, { name: "", qty: 1 }] })}><Plus size={14} />Add item</Button></fieldset>
        <Field label="Notes" hint="Optional"><Textarea rows={2} value={form.notes} onChange={(e) => edit({ notes: e.target.value })} /></Field>
        {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
      </div>}
    </Modal>

    {managing && <BlocksModal blocks={blocks} rooms={rooms} onClose={() => setManaging(false)}
      onSave={async (change) => {
        for (const b of change.write) await (blockCol.rows.some((x) => x.id === b.id) ? blockCol.update(b.id, { name: b.name, floors: b.floors }) : blockCol.create(b));
        for (const r of change.renames) await col.update(r.id, r.patch);
        for (const id of change.remove) await blockCol.remove(id);
        setWhere("");
      }} />}

    <Modal open={!!removing} onClose={() => setRemoving(null)} title={`Remove room ${removing?.number ?? ""}?`} subtitle={removing ? roomTitle(removing, liveClasses) : ""}
      footer={<><Button variant="ghost" disabled={busy} onClick={() => setRemoving(null)}>Keep</Button><Button variant="danger" disabled={busy} onClick={() => removing && remove(removing)}>Yes, remove</Button></>}>
      <p className="text-sm text-on-surface-variant">The room and its property list are removed.{removing?.classId ? " Its class is left without a home room until you give it another." : ""}</p>
    </Modal>
  </div>;
}

/** The school's blocks, each with its floors from the ground up. Nothing is saved until Save. */
function BlocksModal({ blocks, rooms, onClose, onSave }: {
  blocks: Block[]; rooms: Room[]; onClose: () => void; onSave: (change: ReturnType<typeof blocksChange>) => Promise<unknown>;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<Block[]>(blocks);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (next: Block[]) => { setDraft(next); setProblem(""); };
  const patch = (id: string, change: Partial<Block>) => set(draft.map((b) => (b.id === id ? { ...b, ...change } : b)));
  const roomsIn = (b: Block, floor?: string) => { const old = blocks.find((x) => x.id === b.id); return old ? rooms.filter((r) => r.id !== "" && r.block === old.name && (floor === undefined || r.floor === floor)).length : 0; };
  const save = async () => {
    const change = blocksChange(blocks, draft, rooms);
    if (change.error) return setProblem(change.error);
    setBusy(true);
    try { await onSave(change); toast("Blocks and floors saved"); onClose(); }
    catch (cause) { setProblem("Could not save: " + errText(cause)); setBusy(false); }
  };
  return <Modal open onClose={onClose} title="Blocks & floors" subtitle="The buildings of the school and the floors in each. Rooms are placed in them." width="max-w-2xl"
    footer={<><Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save blocks"}</Button></>}>
    <div className="space-y-3">
      {!draft.length && <p className="rounded-lg border border-dashed border-outline-variant p-5 text-center text-sm text-on-surface-variant">No blocks yet. Add one, for example “Main block”, then its floors.</p>}
      {draft.map((b, n) => <fieldset key={b.id} aria-label={`Block ${n + 1}`} className="rounded-lg border border-outline-variant/60 p-3">
        <div className="flex items-end gap-2">
          <Field label="Block name" className="flex-1"><Input placeholder="e.g. Main block" value={b.name} onChange={(e) => patch(b.id, { name: e.target.value })} /></Field>
          <span className="pb-2.5 text-xs text-on-surface-variant">{roomsIn(b)} room{roomsIn(b) === 1 ? "" : "s"}</span>
          <Button size="sm" variant="ghost" aria-label={`Remove block ${n + 1}`} onClick={() => set(draft.filter((x) => x.id !== b.id))}><Trash2 size={14} className="text-error" /></Button>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-on-surface-variant"><Layers size={13} />Floors, from the ground up</p>
        <ul className="mt-2 space-y-2">{b.floors.map((f, i) => <li key={f.id} className="flex items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-container text-xs font-semibold">{i}</span>
          <Input aria-label={`Block ${n + 1} floor ${i + 1}`} value={f.name} onChange={(e) => patch(b.id, { floors: b.floors.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)) })} />
          <Button size="sm" variant="ghost" aria-label={`Remove floor ${i + 1} of block ${n + 1}`} onClick={() => patch(b.id, { floors: b.floors.filter((x) => x.id !== f.id) })}><X size={14} /></Button></li>)}</ul>
        <Button size="sm" variant="outline" className="mt-2" aria-label={`Add floor to block ${n + 1}`} onClick={() => patch(b.id, { floors: [...b.floors, { id: newId("fl"), name: floorName(b.floors.length) }] })}><Plus size={14} />Add floor</Button>
      </fieldset>)}
      <Button variant="outline" onClick={() => set([...draft, { id: newId("blk"), name: "", floors: [{ id: newId("fl"), name: floorName(0) }] }])}><Plus size={16} />Add block</Button>
      {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
    </div>
  </Modal>;
}
