"use client";
// /me/meetings: the teacher's parent meetings (teacher app meetings_screen.dart + the PTM bookings parents make).
//   Class meetings — pm_meetings: schedule (or save a draft), edit, join the Google Meet, mark completed with a summary,
//                    cancel (delete; the server tells the class's parents).
//   Parent bookings — ptm_bookings parents made on the teacher's ptm_slots (published by the school office or the teacher):
//                    who, when, how, the agenda, Join for virtual ones; Cancel a booking with a reason (the parent is told and
//                    the slot is free again); the open slots, Publish slots and Withdraw an open slot.
//   Chat meetings  — msg_meetings scheduled from a parent conversation: schedule, join, reschedule, cancel.
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CalendarCheck, CalendarClock, CalendarPlus, Check, Clock, Copy, ExternalLink, FilePen, History, Info, MapPin, MessageSquareText, Pencil, Plus, Trash2, Users, Video, X,
} from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, LoadingSkeleton, Modal, Select, Switch, Textarea, useToast } from "@/components/ui";
import { Callout, IconTile, Panel, PortalHeader, PortalTabs, StatTile, Surface, type PortalTone } from "@/components/portal/kit";
import { EmptyBlock } from "../behaviour/bits";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { classIdLabel, classRoster, todayIso, useTeachingData } from "../teaching";
import type { ThreadDoc } from "../exams";
import { ChatMeetingDialog, useChatMeetings } from "../messages/chatMeetings";
import { meetingWhen, type ChatMeetingDoc } from "../messages/logic";
import {
  CANCEL_REASON_MAX, CATEGORIES, DURATIONS, blankClassMeeting, blankSlotForm, bookingBoard, bookingState, buildTeacherSlots, canJoinBooking, cancelReasonError,
  chatMeetingBoard, classMeetingBoard, classMeetingErrors, classMeetingFields, dayParts, fmtDay, formOf, isInPerson, newClassMeetingDefaults, slotTaken, slotsByDay,
  soonLabel, spanLabel, startMsOf, statusOf, teacherCancelPatch, timeOfMs, whenMs,
  type ClassMeeting, type ClassMeetingForm, type PtmBooking, type PtmSlot, type TeacherSlotForm,
} from "./logic";

type Tab = "class" | "bookings" | "chat";
const fail = (toast: ReturnType<typeof useToast>, error: unknown, fallback: string) => toast(error instanceof Error && error.message ? error.message : fallback, "error");

export function MeetingsView() {
  const data = useTeachingData();
  const { staffId, teaching } = data;
  const store = useCollection<ClassMeeting>("pm_meetings", teaching, [["teacherId", "==", staffId]]);
  const slots = useCollection<PtmSlot>("ptm_slots", teaching, [["teacherId", "==", staffId]]);
  const bookings = useCollection<PtmBooking>("ptm_bookings", teaching, [["teacherId", "==", staffId]]);
  const chat = useChatMeetings();
  const threads = useCollection<ThreadDoc>("msg_threads", teaching, [["teacherId", "==", staffId]]);
  const [tab, setTab] = useState<Tab>("class");
  const today = todayIso();
  const now = useNow();
  const mine = useMemo(() => store.rows.filter((m) => m.teacherId === staffId), [store.rows, staffId]);
  const board = classMeetingBoard(mine, today);
  const ptm = bookingBoard(slots.rows, bookings.rows, staffId, now);
  const chats = chatMeetingBoard(chat.rows, staffId, now);

  if (!teaching) return <EmptyBlock icon={Users} title="Only teachers hold parent meetings" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!data.ready || !store.ready) return <LoadingSkeleton variant="table" label="Loading meetings…" />;

  return <div className="space-y-6">
    <PortalHeader title="Parent meetings" icon={CalendarClock} eyebrow="Students & parents" subtitle="Class meetings, the slots parents booked with you, and meetings from your chats." />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Overview">
      <StatTile label="Class meetings ahead" value={board.upcoming.length} icon={CalendarClock} tone="brand" />
      <StatTile label="This week" value={board.thisWeek} icon={CalendarPlus} tone="success" />
      <StatTile label="Booked by parents" value={ptm.upcoming.length} icon={Users} tone="purple" />
      <StatTile label="Chat meetings ahead" value={chats.upcoming.length} icon={MessageSquareText} tone="warning" />
    </div>
    <PortalTabs label="Meeting type" value={tab} onChange={(t) => setTab(t)} items={[
      { id: "class", label: "Class meetings", icon: Users, count: board.upcoming.length + board.drafts.length },
      { id: "bookings", label: "Parent bookings", icon: CalendarCheck, count: ptm.upcoming.length },
      { id: "chat", label: "Chat meetings", icon: MessageSquareText, count: chats.upcoming.length },
    ]} />
    {tab === "class" && <ClassMeetings data={data} board={board} store={store} today={today} />}
    {tab === "bookings" && <Bookings board={ptm} now={now} ready={slots.ready && bookings.ready} slots={slots} bookings={bookings}
      staffId={staffId} teacher={data.staffName(staffId)} />}
    {tab === "chat" && <ChatMeetings chat={chat} board={chats} threads={threads.rows.filter((t) => t.teacherId === staffId)} />}
  </div>;
}

// ---- class meetings --------------------------------------------------------------------------------------------

type Teaching = ReturnType<typeof useTeachingData>;
type Store = ReturnType<typeof useCollection<ClassMeeting>>;

function ClassMeetings({ data, board, store, today }: { data: Teaching; board: ReturnType<typeof classMeetingBoard>; store: Store; today: string }) {
  const toast = useToast();
  const [view, setView] = useState<"upcoming" | "drafts" | "completed">("upcoming");
  const [editing, setEditing] = useState<ClassMeeting | "new" | null>(null);
  const [completing, setCompleting] = useState<ClassMeeting | null>(null);
  const [removing, setRemoving] = useState<ClassMeeting | null>(null);
  const [busy, setBusy] = useState(false);
  const list = board[view];
  const classLabel = (id: string) => (id ? classIdLabel(id) : "");

  const save = async (f: ClassMeetingForm, draft: boolean) => {
    const total = classRoster(data.students, f.classId).length;
    const fields = classMeetingFields(f, { classLabel: classLabel(f.classId), total, draft });
    setBusy(true);
    try {
      if (editing && editing !== "new") await store.update(editing.id, fields);
      else await store.create({ ...fields, ...newClassMeetingDefaults(), teacherId: data.staffId } as Omit<ClassMeeting, "id">);
      setEditing(null);
      setView(draft ? "drafts" : "upcoming");
      toast(draft ? "Draft saved" : editing && editing !== "new" && statusOf(editing) === "upcoming" ? "Meeting updated. Parents are told about changes."
        : f.invite ? `Invitation sent to the parents of ${total} ${total === 1 ? "student" : "students"}` : "Meeting scheduled");
    } catch (error) { fail(toast, error, "Could not save the meeting"); }
    finally { setBusy(false); }
  };
  const complete = async (m: ClassMeeting, summary: string) => {
    setBusy(true);
    try { await store.update(m.id, { status: "completed", summary: summary.trim() }); setCompleting(null); toast("Marked as completed"); }
    catch (error) { fail(toast, error, "Could not update the meeting"); }
    finally { setBusy(false); }
  };
  const remove = async (m: ClassMeeting) => {
    setBusy(true);
    try { await store.remove(m.id); setRemoving(null); toast(statusOf(m) === "upcoming" ? "Meeting cancelled. Parents are told." : "Meeting deleted"); }
    catch (error) { fail(toast, error, "Could not remove the meeting"); }
    finally { setBusy(false); }
  };

  return <section aria-label="Class meetings" className="space-y-4">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <PortalTabs label="Class meeting status" value={view} onChange={(v) => setView(v)} items={[
        { id: "upcoming", label: "Upcoming", count: board.upcoming.length }, { id: "drafts", label: "Drafts", count: board.drafts.length },
        { id: "completed", label: "Completed", count: board.completed.length },
      ]} />
      <Button className="!rounded-full" onClick={() => setEditing("new")} disabled={!data.classIds.length}><Plus size={16} />Schedule meeting</Button>
    </div>
    {!list.length ? <EmptyBlock icon={view === "drafts" ? FilePen : view === "completed" ? CalendarCheck : CalendarClock} title={view === "drafts" ? "No drafts" : view === "completed" ? "No completed meetings" : "No upcoming meetings"}
      hint={view === "upcoming" ? (data.classIds.length ? "Use Schedule meeting to invite a class's parents." : "You have no classes yet, so there is no one to invite.") : undefined} />
      : <div className="grid gap-4 md:grid-cols-2">{list.map((m) => <ClassMeetingCard key={m.id} m={m} today={today} classLabel={classLabel(m.classId)}
        onEdit={() => setEditing(m)} onComplete={() => setCompleting(m)} onRemove={() => setRemoving(m)} />)}</div>}

    <ClassMeetingDialog open={editing !== null} existing={editing === "new" ? undefined : editing ?? undefined} busy={busy} today={today}
      classes={data.classIds.map((id) => ({ id, label: classLabel(id), room: data.classOf(id)?.room ?? "", students: classRoster(data.students, id).length }))}
      onClose={() => setEditing(null)} onSave={save} />
    <CompleteDialog meeting={completing} busy={busy} onClose={() => setCompleting(null)} onDone={complete} />
    <Modal open={!!removing} onClose={() => setRemoving(null)} title={removing && statusOf(removing) === "upcoming" ? "Cancel meeting?" : "Delete meeting?"}
      footer={<><Button variant="ghost" onClick={() => setRemoving(null)}>Keep</Button><Button variant="danger" disabled={busy} onClick={() => removing && remove(removing)}>
        {removing && statusOf(removing) === "upcoming" ? "Cancel meeting" : "Delete"}</Button></>}>
      <p>{removing && statusOf(removing) === "upcoming" ? `Parents are told that "${removing.title}" is cancelled.` : `This removes "${removing?.title}".`}</p>
    </Modal>
  </section>;
}

const DATE_TILE: Record<string, string> = {
  brand: "bg-linear-to-br from-[#3B5BEA] to-secondary text-white shadow-[0_8px_18px_-10px_rgb(47_79_216/0.8)]",
  warning: "bg-warning-container text-warning", neutral: "bg-surface-container text-on-surface-variant",
};
const pill = "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition";

function ClassMeetingCard({ m, today, classLabel, onEdit, onComplete, onRemove }: {
  m: ClassMeeting; today: string; classLabel: string; onEdit: () => void; onComplete: () => void; onRemove: () => void;
}) {
  const toast = useToast();
  const [all, setAll] = useState(false);
  const st = statusOf(m);
  const inPerson = isInPerson(m);
  const d = dayParts(m.date);
  const soon = st === "upcoming" ? soonLabel(m.date, today) : "";
  const agenda = (m.agenda ?? []).filter((a) => a.title);
  const shown = all ? agenda : agenda.slice(0, 3);
  const copy = async () => {
    try { await navigator.clipboard.writeText(m.link ?? ""); toast("Meet link copied"); } catch { toast("Could not copy the link", "error"); }
  };
  return <article aria-label={`Meeting ${m.title}`} className="flex flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card sm:p-5">
    <div className="flex items-start gap-3.5">
      <div className={cn("grid w-14 shrink-0 place-items-center rounded-xl py-2 text-center", DATE_TILE[st === "completed" ? "neutral" : st === "draft" ? "warning" : "brand"])} aria-hidden>
        <span className="text-[22px] leading-tight font-extrabold">{d?.day ?? "—"}</span><span className="text-[11px] font-semibold uppercase tracking-wide opacity-90">{d?.month ?? ""}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-bold">{m.title || "Untitled meeting"}</p>
        <p className="truncate text-xs text-on-surface-variant">{[classLabel ? `${classLabel} parents` : m.audience, m.category].filter(Boolean).join(" • ")}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {st === "draft" && <Badge tone="warning">Draft</Badge>}
          {st === "completed" && <Badge><Check size={12} />Completed</Badge>}
          {soon && <Badge tone={soon === "Overdue" ? "danger" : "success"}>{soon}</Badge>}
          <Badge tone={inPerson ? "info" : "brand"}>{inPerson ? <MapPin size={12} /> : <Video size={12} />}{inPerson ? "In person" : "Online"}</Badge>
        </div>
      </div>
    </div>
    <ul className="mt-3.5 space-y-2 rounded-md bg-surface-container-low px-3 py-2.5 text-sm">
      <li className="flex items-center gap-2.5"><Clock size={15} className="shrink-0 text-secondary" /><span>{fmtDay(m.date)} • {spanLabel(m)}</span></li>
      <li className="flex min-w-0 items-center gap-2.5">{inPerson ? <MapPin size={15} className="shrink-0 text-secondary" /> : <Video size={15} className="shrink-0 text-secondary" />}
        <span className="truncate">{inPerson ? m.venue || "Venue not set" : m.link ? m.link.replace("https://", "") : "No Meet link"}</span></li>
    </ul>
    {agenda.length > 0 && <div className="mt-3 rounded-md border border-outline-variant/70 p-3">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-outline">Agenda • {agenda.length} {agenda.length === 1 ? "point" : "points"}</p>
      <ol className="mt-2 space-y-1.5 text-sm">{shown.map((a, i) => <li key={i} className="flex items-start gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-info-container text-[11px] font-bold text-secondary">{i + 1}.</span><span className="min-w-0">{a.title}</span></li>)}</ol>
      {agenda.length > 3 && <button type="button" onClick={() => setAll(!all)} className="mt-1.5 cursor-pointer text-xs font-semibold text-secondary hover:underline">{all ? "Show less" : `Show all ${agenda.length} points`}</button>}
    </div>}
    {st === "completed" && m.summary && <p className="mt-3 rounded-md bg-success-container/50 px-3 py-2 text-sm text-on-surface">{m.summary}</p>}
    <div aria-hidden className="min-h-3 flex-1" />
    <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/60 pt-3">
      {st === "upcoming" && !inPerson && m.link && <a href={m.link} target="_blank" rel="noreferrer"
        className={cn(pill, "bg-secondary text-on-secondary hover:bg-secondary-container")}><Video size={14} />Join Google Meet</a>}
      {st !== "completed" && <Button size="sm" variant="outline" className="!rounded-full" onClick={onEdit}><Pencil size={14} />{st === "draft" ? "Finish & send" : "Edit"}</Button>}
      {st !== "completed" && !inPerson && m.link && <Button size="sm" variant="ghost" className="!rounded-full" onClick={copy} aria-label="Copy Meet link"><Copy size={14} /></Button>}
      {st === "upcoming" && <Button size="sm" variant="ghost" className="!rounded-full" onClick={onComplete}><Check size={14} />Mark completed</Button>}
      <Button size="sm" variant="ghost" className="!rounded-full text-error" onClick={onRemove}><Trash2 size={14} />{st === "upcoming" ? "Cancel" : "Delete"}</Button>
    </div>
  </article>;
}

type ClassChoice = { id: string; label: string; room: string; students: number };

function ClassMeetingDialog({ open, existing, classes, busy, today, onClose, onSave }: {
  open: boolean; existing?: ClassMeeting; classes: ClassChoice[]; busy: boolean; today: string; onClose: () => void; onSave: (f: ClassMeetingForm, draft: boolean) => void;
}) {
  const [f, setF] = useState<ClassMeetingForm>(() => blankClassMeeting(today));
  const [point, setPoint] = useState("");
  const [shown, setShown] = useState<"" | "draft" | "send">("");
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = open ? existing?.id ?? "new" : null;
  if (key !== openedFor) { // reset the form whenever the dialog opens for another meeting
    setOpenedFor(key);
    if (key) { setF(existing ? formOf(existing) : blankClassMeeting(today, classes[0]?.id ?? "", classes[0]?.room ?? "")); setPoint(""); setShown(""); }
  }
  const cls = classes.find((c) => c.id === f.classId);
  const errors = shown ? classMeetingErrors(f, new Date(), shown === "draft") : {};
  const set = <K extends keyof ClassMeetingForm>(k: K, v: ClassMeetingForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const addPoint = () => { const t = point.trim(); if (!t) return; set("agenda", [...f.agenda, t]); setPoint(""); };
  const submit = (draft: boolean) => {
    const withPoint = point.trim() ? { ...f, agenda: [...f.agenda, point.trim()] } : f; // a typed point counts even if Add wasn't pressed
    if (withPoint !== f) { setF(withPoint); setPoint(""); }
    setShown(draft ? "draft" : "send");
    if (Object.keys(classMeetingErrors(withPoint, new Date(), draft)).length) return;
    onSave(withPoint, draft);
  };
  const isUpcoming = existing && statusOf(existing) === "upcoming";
  return <Modal open={open} onClose={onClose} width="max-w-2xl" title={existing ? "Edit meeting" : "Schedule meeting"}
    subtitle={cls ? `Parents of ${cls.students} ${cls.students === 1 ? "student" : "students"} in ${cls.label} are invited` : "Choose the class to invite"}
    footer={<>
      {!isUpcoming && <Button variant="outline" disabled={busy} onClick={() => submit(true)}>Save draft</Button>}
      <Button disabled={busy} onClick={() => submit(false)}>{isUpcoming ? "Save changes" : "Send invitation"}</Button>
    </>}>
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" required error={errors.title} className="sm:col-span-2">
          <Input value={f.title} placeholder="e.g. Term 1 progress review" onChange={(e) => set("title", e.target.value)} />
        </Field>
        <Field label="Class" required error={errors.classId}>
          <Select value={f.classId} onChange={(e) => { const c = classes.find((x) => x.id === e.target.value); setF((p) => ({ ...p, classId: e.target.value, venue: p.venue || c?.room || "" })); }}>
            <option value="">Select class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Field>
        <Field label="Category">
          <Select value={f.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
        </Field>
      </div>
      <div role="group" aria-label="Where" className="grid grid-cols-2 gap-2">
        {([[false, "In person", MapPin], [true, "Online (Google Meet)", Video]] as const).map(([online, label, Icon]) =>
          <button key={label} type="button" aria-pressed={f.online === online} onClick={() => set("online", online)}
            className={cn("flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition",
              f.online === online ? "border-secondary bg-info-container text-secondary ring-2 ring-secondary/15" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low")}>
            <Icon size={16} />{label}</button>)}
      </div>
      {f.online
        ? <Field label="Google Meet link" required error={errors.link} hint="Create the meeting in Google Meet and paste its link">
          <Input value={f.link} placeholder="https://meet.google.com/abc-defg-hij" onChange={(e) => set("link", e.target.value)} /></Field>
        : <Field label="Venue" required error={errors.venue}><Input value={f.venue} placeholder="e.g. Room 204" onChange={(e) => set("venue", e.target.value)} /></Field>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Date" required error={errors.date}><Input type="date" value={f.date} min={today} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Start time" required><Input type="time" value={f.time} onChange={(e) => set("time", e.target.value)} /></Field>
        <Field label="Duration">
          <Select value={String(f.mins)} onChange={(e) => set("mins", Number(e.target.value))}>{DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}</Select>
        </Field>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-on-surface-variant">Agenda<span className="text-error"> *</span></p>
        {f.agenda.length > 0 && <ol aria-label="Agenda points" className="mb-2 space-y-1.5">
          {f.agenda.map((a, i) => <li key={i} className="flex items-center gap-2 rounded-lg border border-outline-variant/60 bg-surface-container-low px-3 py-1.5 text-sm">
            <span className="font-semibold text-secondary">{i + 1}.</span><span className="min-w-0 flex-1 truncate">{a}</span>
            <button type="button" aria-label={`Remove ${a}`} onClick={() => set("agenda", f.agenda.filter((_, j) => j !== i))} className="cursor-pointer rounded p-0.5 text-outline hover:bg-surface-container"><X size={14} /></button>
          </li>)}
        </ol>}
        <div className="flex gap-2">
          <Input aria-label="Agenda point" value={point} placeholder="Add a discussion point" onChange={(e) => setPoint(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPoint(); } }} />
          <Button variant="outline" onClick={addPoint}>Add</Button>
        </div>
        {errors.agenda && <p className="mt-1 text-xs text-error">{errors.agenda}</p>}
      </div>
      {!isUpcoming && <Switch checked={f.invite} onChange={(v) => set("invite", v)} label="Send the invitation to parents" />}
    </div>
  </Modal>;
}

function CompleteDialog({ meeting, busy, onClose, onDone }: { meeting: ClassMeeting | null; busy: boolean; onClose: () => void; onDone: (m: ClassMeeting, summary: string) => void }) {
  const [summary, setSummary] = useState("");
  const [forId, setForId] = useState<string | null>(null);
  if ((meeting?.id ?? null) !== forId) { setForId(meeting?.id ?? null); setSummary(meeting?.summary ?? ""); }
  return <Modal open={!!meeting} onClose={onClose} title="Mark as completed" subtitle={meeting?.title}
    footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={busy} onClick={() => meeting && onDone(meeting, summary)}>Mark completed</Button></>}>
    <Field label="Summary" hint="Optional: what was discussed and agreed">
      <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Key points and follow-ups" />
    </Field>
  </Modal>;
}

// ---- parent bookings -------------------------------------------------------------------------------------------

const STATE_BADGE: Record<ReturnType<typeof bookingState>, [string, "brand" | "success" | "danger" | "neutral" | "warning"]> = {
  upcoming: ["Scheduled", "brand"], live: ["Now", "success"], ended: ["Held", "neutral"], attended: ["Attended", "success"], missed: ["Missed", "warning"], cancelled: ["Cancelled", "danger"],
};

type SlotStore = ReturnType<typeof useCollection<PtmSlot>>;
type BookingStore = ReturnType<typeof useCollection<PtmBooking>>;

function Bookings({ board, now, ready, slots, bookings, staffId, teacher }: {
  board: ReturnType<typeof bookingBoard>; now: number; ready: boolean; slots: SlotStore; bookings: BookingStore; staffId: string; teacher: string;
}) {
  const toast = useToast();
  const [showPast, setShowPast] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [cancelling, setCancelling] = useState<PtmBooking | null>(null);
  const [withdrawing, setWithdrawing] = useState<PtmSlot | null>(null);
  const [busy, setBusy] = useState(false);
  if (!ready) return <LoadingSkeleton variant="card" label="Loading bookings…" />;

  const publish = async (rows: Parameters<typeof slots.create>[0][]) => {
    for (const r of rows) await slots.create(r);
    toast(`${rows.length} slot${rows.length === 1 ? "" : "s"} published. Parents can book ${rows.length === 1 ? "it" : "them"} in the parent app.`);
  };
  const withdraw = async (slot: PtmSlot) => {
    if (slotTaken(slot.id, bookings.rows)) { toast("A parent has booked this slot. Cancel the meeting first.", "error"); return; }
    setBusy(true);
    try { await slots.remove(slot.id); setWithdrawing(null); toast("Slot withdrawn"); }
    catch (error) { fail(toast, error, "Could not withdraw the slot"); }
    finally { setBusy(false); }
  };
  const cancel = async (b: PtmBooking, reason: string, alsoWithdraw: boolean) => {
    await bookings.update(b.id, teacherCancelPatch(reason));
    let note = "Meeting cancelled. The parent is told and the slot is open again.";
    if (alsoWithdraw) {
      try { await slots.remove(b.slotId || b.id); note = "Meeting cancelled and the slot withdrawn. The parent is told."; }
      catch { note = "Meeting cancelled (the parent is told), but the slot could not be withdrawn."; }
    }
    setCancelling(null);
    toast(note);
  };

  return <section aria-label="Parent bookings" className="space-y-5">
    <Callout icon={Info} action={<Button size="sm" className="!h-9 !rounded-full" onClick={() => setPublishing(true)}><Plus size={16} />Publish slots</Button>} className="flex-wrap">
      Parents of your students book these slots in the parent app. You and the school office can publish slots; you can cancel a booked meeting with a note to the parent.
    </Callout>
    <div className="grid gap-5 xl:grid-cols-3">
      <Panel title="Booked" icon={CalendarCheck} tone="purple" subtitle={`${board.upcoming.length} upcoming`} className="xl:col-span-2">
        {!board.upcoming.length ? <EmptyBlock card={false} icon={CalendarCheck} title="No bookings yet" hint="Meetings parents book on your slots show here." className="!py-8" />
          : <div className="grid gap-3 md:grid-cols-2">{board.upcoming.map((b) => <BookingCard key={b.id} b={b} now={now} onCancel={() => setCancelling(b)} />)}</div>}
      </Panel>
      <Panel title="Open slots" icon={Clock} tone="success" subtitle={`${board.open.length} free to book`}>
        {!board.open.length ? <p className="text-sm text-on-surface-variant">No open slots. Use Publish slots to offer times to parents.</p>
          : <div className="space-y-3.5">{slotsByDay(board.open).map((g) => <div key={g.day} className="space-y-2">
            <p className="text-xs font-bold text-on-surface">{g.day}</p>
            <ul className="flex flex-wrap gap-2" aria-label={`Open slots ${g.day}`}>{g.slots.map((s) => <li key={s.id}
              className="inline-flex items-center gap-1 rounded-full bg-success-container/60 py-1 pr-1 pl-3 text-sm font-medium ring-1 ring-success/15" title={[s.room, ...(s.modes ?? [])].filter(Boolean).join(" · ")}>
              {timeOfMs(startMsOf(s))} <span className="text-on-surface-variant">· {s.mins ?? 20} min</span>
              <button type="button" aria-label={`Withdraw slot ${timeOfMs(startMsOf(s))} ${g.day}`} onClick={() => setWithdrawing(s)}
                className="grid size-6 cursor-pointer place-items-center rounded-full text-on-surface-variant hover:bg-white hover:text-error"><X size={14} /></button></li>)}</ul>
          </div>)}</div>}
      </Panel>
    </div>
    {board.past.length > 0 && <div className="space-y-3">
      <button type="button" onClick={() => setShowPast(!showPast)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-3.5 py-1.5 text-xs font-semibold text-on-surface-variant hover:text-on-surface"><History size={14} aria-hidden />{showPast ? "Hide" : "Show"} past and cancelled ({board.past.length})</button>
      {showPast && <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{board.past.map((b) => <BookingCard key={b.id} b={b} now={now} />)}</div>}
    </div>}

    <PublishSlotsDialog open={publishing} onClose={() => setPublishing(false)} onPublish={publish}
      build={(f) => buildTeacherSlots(f, { staffId, teacher, slots: slots.rows, now: Math.max(now, Date.now()), when: whenMs })} />
    <CancelBookingDialog booking={cancelling} onClose={() => setCancelling(null)} onConfirm={cancel} />
    <Modal open={!!withdrawing} onClose={() => setWithdrawing(null)} title="Withdraw this slot?"
      footer={<><Button variant="ghost" onClick={() => setWithdrawing(null)}>Keep</Button>
        <Button variant="danger" disabled={busy} onClick={() => withdrawing && withdraw(withdrawing)}>Withdraw slot</Button></>}>
      <p>{withdrawing ? `Parents can no longer book ${whenMs(startMsOf(withdrawing))}.` : ""}</p>
    </Modal>
  </section>;
}

function PublishSlotsDialog({ open, onClose, onPublish, build }: {
  open: boolean; onClose: () => void; onPublish: (rows: Parameters<SlotStore["create"]>[0][]) => Promise<void>;
  build: (f: TeacherSlotForm) => ReturnType<typeof buildTeacherSlots>;
}) {
  const [f, setF] = useState<TeacherSlotForm>(blankSlotForm);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof TeacherSlotForm>(k: K, v: TeacherSlotForm[K]) => { setF((p) => ({ ...p, [k]: v })); setErr(""); };
  const close = () => { setF(blankSlotForm()); setErr(""); onClose(); };
  async function submit() {
    const r = build(f);
    if ("error" in r) { setErr(r.error); return; }
    setBusy(true);
    try { await onPublish(r.rows); close(); } catch { setErr("Could not publish the slots. Check that each slot is in the future and try again."); } finally { setBusy(false); }
  }
  return <Modal open={open} onClose={close} title="Publish meeting slots" subtitle="Parents of your students can book them in the parent app."
    footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button disabled={busy} onClick={() => void submit()}>{busy ? "Publishing…" : "Publish"}</Button></>}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Date" required><Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
      <Field label="First slot at" required><Input type="time" value={f.from} onChange={(e) => set("from", e.target.value)} /></Field>
      <Field label="Number of slots"><Input type="number" min={1} max={20} value={f.count} onChange={(e) => set("count", e.target.value)} /></Field>
      <Field label="Minutes each"><Input type="number" min={5} max={120} value={f.mins} onChange={(e) => set("mins", e.target.value)} /></Field>
      <Field label="Gap between slots (min)"><Input type="number" min={0} max={60} value={f.gap} onChange={(e) => set("gap", e.target.value)} /></Field>
      <div className="flex items-end gap-4 pb-2 text-sm">
        <label className="flex items-center gap-2"><Checkbox checked={f.inPerson} onChange={(e) => set("inPerson", e.target.checked)} />In person</label>
        <label className="flex items-center gap-2"><Checkbox checked={f.virtual} onChange={(e) => set("virtual", e.target.checked)} />Virtual</label>
      </div>
      {f.inPerson && <Field label="Room" required hint="Where the parent should come" className="sm:col-span-2"><Input value={f.room} onChange={(e) => set("room", e.target.value)} placeholder="e.g. Room 204" /></Field>}
      {f.virtual && <Field label="Google Meet link" hint="Optional" className="sm:col-span-2"><Input value={f.link} onChange={(e) => set("link", e.target.value)} placeholder="https://meet.google.com/…" /></Field>}
    </div>
    {err && <p className="mt-3 text-sm text-error" role="alert">{err}</p>}
  </Modal>;
}

function CancelBookingDialog({ booking, onClose, onConfirm }: { booking: PtmBooking | null; onClose: () => void; onConfirm: (b: PtmBooking, reason: string, alsoWithdraw: boolean) => Promise<void> }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [withdraw, setWithdraw] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [forId, setForId] = useState<string | null>(null);
  if ((booking?.id ?? null) !== forId) { setForId(booking?.id ?? null); setReason(""); setWithdraw(false); setErr(""); }
  async function go() {
    if (!booking) return;
    const e = cancelReasonError(reason);
    if (e) { setErr(e); return; }
    setBusy(true);
    try { await onConfirm(booking, reason, withdraw); } catch (error) { fail(toast, error, "Could not cancel the meeting"); } finally { setBusy(false); }
  }
  return <Modal open={!!booking} onClose={onClose} title="Cancel this meeting?" subtitle={booking ? `${booking.studentName || "Student"} · ${whenMs(startMsOf(booking))}` : undefined}
    footer={<><Button variant="ghost" onClick={onClose}>Keep</Button><Button variant="danger" disabled={busy} onClick={() => void go()}>Cancel meeting</Button></>}>
    <div className="space-y-3">
      <Field label="Note to the parent" required error={err || undefined} hint={`The parent is told the meeting is cancelled, with this note. ${reason.length} / ${CANCEL_REASON_MAX}`}>
        <Textarea value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} placeholder="e.g. I am on exam duty then. Please book another time." />
      </Field>
      <Switch checked={withdraw} onChange={setWithdraw} label="Also withdraw this slot (otherwise it is open for booking again)" />
    </div>
  </Modal>;
}

const STATE_PTONE: Record<string, PortalTone> = { brand: "brand", success: "success", danger: "danger", neutral: "neutral", warning: "warning" };

function BookingCard({ b, now, onCancel }: { b: PtmBooking; now: number; onCancel?: () => void }) {
  const state = bookingState(b, now);
  const [label, tone] = STATE_BADGE[state];
  const virtual = b.mode === "Virtual";
  const join = canJoinBooking(b, now);
  return <article aria-label={`Booking ${b.studentName ?? b.studentId ?? ""}`} className="flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card">
    <div className="flex items-start gap-3">
      <IconTile icon={virtual ? Video : Users} tone={STATE_PTONE[tone]} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{b.studentName || "Student"}{b.classId ? <span className="font-normal text-on-surface-variant"> · {classIdLabel(b.classId)}</span> : null}</p>
        <p className="truncate text-xs text-on-surface-variant">{b.parentName ? `Booked by ${b.parentName}` : "Booked by a parent"}</p>
      </div>
      <Badge tone={tone}>{label}</Badge>
    </div>
    <ul className="mt-3 space-y-1.5 rounded-md bg-surface-container-low px-3 py-2.5 text-sm">
      <li className="flex items-center gap-2.5"><Clock size={15} className="shrink-0 text-secondary" />{whenMs(startMsOf(b))} · {b.mins ?? 20} min</li>
      <li className="flex min-w-0 items-center gap-2.5">{virtual ? <Video size={15} className="shrink-0 text-secondary" /> : <MapPin size={15} className="shrink-0 text-secondary" />}
        <span className="truncate">{virtual ? (b.link ? "Google Meet" : "Online · no link yet") : b.room || "School office"}</span></li>
    </ul>
    {b.agenda && <p className="mt-2.5 text-sm"><span className="font-semibold">Agenda: </span><span className="text-on-surface-variant">{b.agenda}</span></p>}
    {state === "cancelled" && <p className="mt-2 rounded-md bg-error-container/60 px-3 py-1.5 text-xs text-error">Cancelled{b.cancelledBy ? ` by the ${b.cancelledBy}` : ""}{b.cancelReason ? ` · ${b.cancelReason}` : ""}</p>}
    {b.minutes && <p className="mt-2 text-sm text-on-surface-variant"><span className="font-semibold">Notes: </span>{b.minutes}</p>}
    {(virtual && b.link && ["upcoming", "live"].includes(state) || (onCancel && state === "upcoming")) && <>
      <div aria-hidden className="min-h-3 flex-1" />
      <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/60 pt-3">
        {virtual && b.link && ["upcoming", "live"].includes(state) && (join
          ? <a href={b.link} target="_blank" rel="noreferrer" className={cn(pill, "bg-secondary text-on-secondary hover:bg-secondary-container")}><Video size={14} />Join meeting</a>
          : <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant"><Clock size={12} />Join opens 10 minutes before the start</span>)}
        {onCancel && state === "upcoming" && <Button size="sm" variant="ghost" className="ml-auto !rounded-full text-error" onClick={onCancel}><X size={14} />Cancel meeting</Button>}
      </div>
    </>}
  </article>;
}

// ---- chat meetings ---------------------------------------------------------------------------------------------

function ChatMeetings({ chat, board, threads }: { chat: ReturnType<typeof useChatMeetings>; board: ReturnType<typeof chatMeetingBoard<ChatMeetingDoc>>; threads: ThreadDoc[] }) {
  const toast = useToast();
  const [dialog, setDialog] = useState<ChatMeetingDoc | "new" | null>(null);
  const [cancelling, setCancelling] = useState<ChatMeetingDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string, bad: string) => {
    setBusy(true);
    try { await fn(); toast(ok); return true; } catch (error) { fail(toast, error, bad); return false; } finally { setBusy(false); }
  };
  const submit = async (threadId: string, f: Parameters<typeof chat.schedule>[1]) => {
    const existing = dialog !== "new" ? dialog : null;
    const t = threads.find((x) => x.id === threadId);
    const done = existing ? await run(() => chat.reschedule(existing, f), "Meeting rescheduled", "Could not reschedule the meeting")
      : t ? await run(() => chat.schedule(t, f), "Meeting scheduled", "Could not schedule the meeting") : false;
    if (done) setDialog(null);
  };
  const card = (m: ChatMeetingDoc, past: boolean) => <article key={m.id} aria-label={`Chat meeting ${m.studentName ?? ""}`} className="flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card">
    <div className="flex items-start gap-3">
      <IconTile icon={Video} tone={m.status === "cancelled" ? "danger" : past ? "neutral" : "warning"} size={40} />
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{m.guardian || "Guardian"}{m.studentName ? <span className="font-normal text-on-surface-variant"> · {m.studentName}</span> : null}</p>
        <p className="text-sm text-on-surface-variant">{meetingWhen(m.date, m.time)}</p></div>
      {m.status === "cancelled" ? <Badge tone="danger">Cancelled</Badge> : past ? <Badge>Ended</Badge> : <Badge tone="brand">Scheduled</Badge>}
    </div>
    {m.note && <p className="mt-2.5 rounded-md bg-surface-container-low px-3 py-2 text-sm text-on-surface-variant">{m.note}</p>}
    <div aria-hidden className="min-h-3 flex-1" />
    <div className="flex flex-wrap gap-2 border-t border-outline-variant/60 pt-3">
      {!past && <a href={m.link} target="_blank" rel="noreferrer" className={cn(pill, "bg-secondary text-on-secondary hover:bg-secondary-container")}><Video size={14} />Join</a>}
      <Link href={`/me/messages?thread=${encodeURIComponent(m.threadId)}`} className={cn(pill, "border border-outline-variant hover:bg-surface-container-low")}><ExternalLink size={14} />Open chat</Link>
      {!past && <Button size="sm" variant="ghost" className="!rounded-full" onClick={() => setDialog(m)}><Pencil size={14} />Reschedule</Button>}
      {!past && <Button size="sm" variant="ghost" className="!rounded-full text-error" onClick={() => setCancelling(m)}><X size={14} />Cancel</Button>}
    </div>
  </article>;
  return <section aria-label="Chat meetings" className="space-y-4">
    <Callout icon={MessageSquareText} tone="warning" action={<Button size="sm" className="!h-9 !rounded-full" onClick={() => setDialog("new")} disabled={!threads.length}><Plus size={16} />Schedule chat meeting</Button>} className="flex-wrap">
      Google Meet calls with one family, scheduled from a parent conversation.
    </Callout>
    {!board.upcoming.length ? <EmptyBlock icon={Video} title="No chat meetings ahead" hint={threads.length ? "Schedule one with a guardian you message." : "Start a conversation in Parent messages first."} />
      : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{board.upcoming.map((m) => card(m, false))}</div>}
    {board.past.length > 0 && <Surface className="p-4"><details className="group"><summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-on-surface-variant"><History size={14} aria-hidden />Past and cancelled ({board.past.length})</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{board.past.map((m) => card(m, true))}</div></details></Surface>}
    <ChatMeetingDialog open={dialog !== null} onClose={() => setDialog(null)} threads={threads} existing={dialog !== "new" ? dialog ?? undefined : undefined} busy={busy} onSubmit={submit} />
    <Modal open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel this meeting?"
      footer={<><Button variant="ghost" onClick={() => setCancelling(null)}>Keep</Button>
        <Button variant="danger" disabled={busy} onClick={async () => { const m = cancelling; if (m && await run(() => chat.cancel(m), "Meeting cancelled", "Could not cancel the meeting")) setCancelling(null); }}>Cancel meeting</Button></>}>
      <p>{cancelling ? `The parent is told the meeting on ${meetingWhen(cancelling.date, cancelling.time)} is cancelled.` : ""}</p>
    </Modal>
  </section>;
}
