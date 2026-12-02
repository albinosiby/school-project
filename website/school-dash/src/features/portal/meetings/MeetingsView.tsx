"use client";
// /me/meetings: the teacher's parent meetings (teacher app meetings_screen.dart + the meeting requests parents send).
//   Class meetings — pm_meetings: schedule (or save a draft), edit, join the Google Meet, mark completed with a summary,
//                    cancel (delete; the server tells the class's parents).
//   Parent requests — ptm_requests parents send (contract 13.7a): Requests (Schedule / Decline), Upcoming (Reschedule /
//                    Cancel / Mark done / Open Meet) and Past; earlier ptm_bookings from the retired slot system as history.
//   Chat meetings  — msg_meetings scheduled from a parent conversation: schedule, join, reschedule, cancel.
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CalendarCheck, CalendarClock, CalendarPlus, Check, Clock, Copy, ExternalLink, FilePen, History, Inbox, Info, MapPin, MessageSquareText, Pencil, Plus, Trash2, Users, Video, X,
} from "lucide-react";
import { Badge, Button, Field, Input, LoadingSkeleton, Modal, Select, Switch, Textarea, useToast } from "@/components/ui";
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
  CATEGORIES, DURATIONS, LINK_MAX, MEET_NEW, MINUTES_MAX, NOTE_MAX, REASON_MAX, REQUEST_DURATIONS, ROOM_MAX, blankClassMeeting, bookingBoard, bookingState,
  canJoinBooking, chatMeetingBoard, classMeetingBoard, classMeetingErrors, classMeetingFields, completePatch, dayParts, declinePatch, endMsOf, fmtDay, formOf,
  isInPerson, isVirtual, newClassMeetingDefaults, reasonError, requestBoard, schedulePatch, scheduleErrors, scheduleFormOf, soonLabel, spanLabel, startMsOf,
  statusOf, teacherCancelPatch, whenMs,
  type ClassMeeting, type ClassMeetingForm, type PtmBooking, type PtmRequest, type ScheduleForm,
} from "./logic";

type Tab = "class" | "requests" | "chat";
const fail = (toast: ReturnType<typeof useToast>, error: unknown, fallback: string) => toast(error instanceof Error && error.message ? error.message : fallback, "error");

export function MeetingsView() {
  const data = useTeachingData();
  const { staffId, teaching } = data;
  const store = useCollection<ClassMeeting>("pm_meetings", teaching, [["teacherId", "==", staffId]]);
  const requests = useCollection<PtmRequest>("ptm_requests", teaching, [["teacherId", "==", staffId]]);
  const bookings = useCollection<PtmBooking>("ptm_bookings", teaching, [["teacherId", "==", staffId]]);
  const chat = useChatMeetings();
  const threads = useCollection<ThreadDoc>("msg_threads", teaching, [["teacherId", "==", staffId]]);
  const [tab, setTab] = useState<Tab>("class");
  const today = todayIso();
  const now = useNow();
  const mine = useMemo(() => store.rows.filter((m) => m.teacherId === staffId), [store.rows, staffId]);
  const board = classMeetingBoard(mine, today);
  const ptm = requestBoard(requests.rows, staffId, now);
  const chats = chatMeetingBoard(chat.rows, staffId, now);

  if (!teaching) return <EmptyBlock icon={Users} title="Only teachers hold parent meetings" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!data.ready || !store.ready) return <LoadingSkeleton variant="table" label="Loading meetings…" />;

  return <div className="space-y-6">
    <PortalHeader title="Parent meetings" icon={CalendarClock} eyebrow="Students & parents" subtitle="Class meetings, meetings parents ask you for, and meetings from your chats." />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Overview">
      <StatTile label="Class meetings ahead" value={board.upcoming.length} icon={CalendarClock} tone="brand" />
      <StatTile label="This week" value={board.thisWeek} icon={CalendarPlus} tone="success" />
      <StatTile label="Parent requests" value={ptm.requests.length} icon={Inbox} tone="purple" />
      <StatTile label="Chat meetings ahead" value={chats.upcoming.length} icon={MessageSquareText} tone="warning" />
    </div>
    <PortalTabs label="Meeting type" value={tab} onChange={(t) => setTab(t)} items={[
      { id: "class", label: "Class meetings", icon: Users, count: board.upcoming.length + board.drafts.length },
      { id: "requests", label: "Parent requests", icon: Inbox, count: ptm.requests.length },
      { id: "chat", label: "Chat meetings", icon: MessageSquareText, count: chats.upcoming.length },
    ]} />
    {tab === "class" && <ClassMeetings data={data} board={board} store={store} today={today} />}
    {tab === "requests" && <ParentRequests board={ptm} requests={requests} bookings={bookings} staffId={staffId} now={now}
      room={data.classIds.map((id) => data.classOf(id)?.room ?? "").find(Boolean) ?? ""} />}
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

// ---- parent meeting requests (ptm_requests) and earlier slot bookings -------------------------------------------

type RequestStore = ReturnType<typeof useCollection<PtmRequest>>;
type BookingStore = ReturnType<typeof useCollection<PtmBooking>>;
type RequestBoard = ReturnType<typeof requestBoard>;

const REQUEST_BADGE: Record<string, [string, "brand" | "success" | "danger" | "neutral" | "warning" | "info"]> = {
  Requested: ["Requested", "warning"], Scheduled: ["Scheduled", "brand"], Declined: ["Declined", "danger"], Cancelled: ["Cancelled", "danger"], Completed: ["Done", "success"],
};
const modeLabel = (mode?: string) => (isVirtual(mode) ? "Google Meet" : "In person");

function ParentRequests({ board, requests, bookings, staffId, now, room }: { board: RequestBoard; requests: RequestStore; bookings: BookingStore; staffId: string; now: number; room: string }) {
  const toast = useToast();
  const [scheduling, setScheduling] = useState<PtmRequest | null>(null);
  const [declining, setDeclining] = useState<PtmRequest | null>(null);
  const [cancelling, setCancelling] = useState<PtmRequest | null>(null);
  const [completing, setCompleting] = useState<PtmRequest | null>(null);
  const [cancellingBooking, setCancellingBooking] = useState<PtmBooking | null>(null);
  const legacy = bookingBoard(bookings.rows, staffId, now);
  if (!requests.ready) return <LoadingSkeleton variant="card" label="Loading meeting requests…" />;

  const schedule = async (r: PtmRequest, f: ScheduleForm) => {
    const again = r.status === "Scheduled";
    await requests.update(r.id, schedulePatch(f));
    setScheduling(null);
    toast(again ? "Meeting rescheduled. The parent is told." : "Meeting scheduled. The parent is told.");
  };
  const decline = async (r: PtmRequest, reason: string) => { await requests.update(r.id, declinePatch(reason)); setDeclining(null); toast("Request declined. The parent is told."); };
  const cancel = async (r: PtmRequest, reason: string) => { await requests.update(r.id, teacherCancelPatch(reason)); setCancelling(null); toast("Meeting cancelled. The parent is told."); };
  const complete = async (r: PtmRequest, minutes: string) => { await requests.update(r.id, completePatch(minutes)); setCompleting(null); toast("Marked as done"); };
  const cancelBooking = async (b: PtmBooking, reason: string) => { await bookings.update(b.id, teacherCancelPatch(reason)); setCancellingBooking(null); toast("Meeting cancelled. The parent is told."); };

  return <section aria-label="Parent requests" className="space-y-5">
    <Callout icon={Info} className="flex-wrap">
      Parents ask for a meeting from the parent app. Choose a time and a room, or a Google Meet link for an online meeting; the parent is told each time you schedule, change or cancel it.
    </Callout>
    <Panel title="Requests" icon={Inbox} tone="warning" subtitle={`${board.requests.length} waiting for a time`}>
      {!board.requests.length ? <EmptyBlock card={false} icon={Inbox} title="No open requests" hint="Meeting requests from parents show here." className="!py-8" />
        : <div className="grid gap-3 md:grid-cols-2">{board.requests.map((r) => <RequestCard key={r.id} r={r} now={now}
          onSchedule={() => setScheduling(r)} onDecline={() => setDeclining(r)} />)}</div>}
    </Panel>
    <Panel title="Upcoming" icon={CalendarCheck} tone="purple" subtitle={`${board.upcoming.length} scheduled`}>
      {!board.upcoming.length ? <EmptyBlock card={false} icon={CalendarCheck} title="No meetings scheduled" hint="Meetings you schedule from a request show here." className="!py-8" />
        : <div className="grid gap-3 md:grid-cols-2">{board.upcoming.map((r) => <RequestCard key={r.id} r={r} now={now}
          onSchedule={() => setScheduling(r)} onCancel={() => setCancelling(r)} onComplete={() => setCompleting(r)} />)}</div>}
    </Panel>
    {board.past.length > 0 && <Surface className="p-4"><details className="group"><summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-on-surface-variant"><History size={14} aria-hidden />Past ({board.past.length})</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{board.past.map((r) => <RequestCard key={r.id} r={r} now={now}
        onComplete={r.status === "Scheduled" ? () => setCompleting(r) : undefined} />)}</div></details></Surface>}
    {legacy.upcoming.length + legacy.past.length > 0 && <Surface className="p-4"><details className="group"><summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-on-surface-variant"><History size={14} aria-hidden />Earlier slot bookings ({legacy.upcoming.length + legacy.past.length})</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[...legacy.upcoming, ...legacy.past].map((b) => <BookingCard key={b.id} b={b} now={now} onCancel={() => setCancellingBooking(b)} />)}</div></details></Surface>}

    <ScheduleDialog request={scheduling} now={now} room={room} onClose={() => setScheduling(null)} onSave={schedule} />
    <ReasonDialog target={declining} title="Decline this request?" label="Reason for the parent" cta="Decline request" empty="Tell the parent why you are declining"
      placeholder="e.g. We discussed this at the PTM last week. Message me if you need more." onClose={() => setDeclining(null)} onConfirm={decline} />
    <ReasonDialog target={cancelling} title="Cancel this meeting?" label="Note to the parent" cta="Cancel meeting" empty="Tell the parent why the meeting is cancelled"
      placeholder="e.g. I am on exam duty then. Please send another request." onClose={() => setCancelling(null)} onConfirm={cancel} />
    <ReasonDialog target={cancellingBooking} title="Cancel this meeting?" label="Note to the parent" cta="Cancel meeting" empty="Tell the parent why the meeting is cancelled"
      placeholder="e.g. I am on exam duty then." onClose={() => setCancellingBooking(null)} onConfirm={cancelBooking} />
    <DoneDialog request={completing} onClose={() => setCompleting(null)} onDone={complete} />
  </section>;
}

function RequestCard({ r, now, onSchedule, onDecline, onCancel, onComplete }: {
  r: PtmRequest; now: number; onSchedule?: () => void; onDecline?: () => void; onCancel?: () => void; onComplete?: () => void;
}) {
  const status = r.status ?? "Requested";
  const requested = status === "Requested";
  const scheduled = status === "Scheduled";
  const ended = scheduled && endMsOf(r) <= now;
  const [label, tone] = ended ? ["Not marked done", "neutral"] as const : REQUEST_BADGE[status] ?? [status, "neutral"] as const;
  const virtual = isVirtual(r.mode);
  return <article aria-label={`Request ${r.studentName ?? r.studentId ?? ""}`} className="flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card">
    <div className="flex items-start gap-3">
      <IconTile icon={virtual ? Video : Users} tone={requested ? "warning" : scheduled && !ended ? "purple" : status === "Completed" ? "success" : status === "Scheduled" ? "neutral" : "danger"} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{r.studentName || "Student"}{r.classId ? <span className="font-normal text-on-surface-variant"> · {classIdLabel(r.classId)}</span> : null}</p>
        <p className="truncate text-xs text-on-surface-variant">{r.parentName ? `Requested by ${r.parentName}` : "Requested by a parent"}</p>
      </div>
      <Badge tone={tone}>{label}</Badge>
    </div>
    <ul className="mt-3 space-y-1.5 rounded-md bg-surface-container-low px-3 py-2.5 text-sm">
      {requested ? <>
        <li className="flex items-center gap-2.5">{virtual ? <Video size={15} className="shrink-0 text-secondary" /> : <MapPin size={15} className="shrink-0 text-secondary" />}Prefers {virtual ? "online (Google Meet)" : "in person"}</li>
        {r.preferred && <li className="flex items-center gap-2.5"><Clock size={15} className="shrink-0 text-secondary" />{r.preferred}</li>}
      </> : startMsOf(r) > 0 && <>
        <li className="flex items-center gap-2.5"><Clock size={15} className="shrink-0 text-secondary" />{whenMs(startMsOf(r))} · {r.mins ?? 20} min</li>
        <li className="flex min-w-0 items-center gap-2.5">{virtual ? <Video size={15} className="shrink-0 text-secondary" /> : <MapPin size={15} className="shrink-0 text-secondary" />}
          <span className="truncate">{virtual ? (r.link ? r.link.replace("https://", "") : "Google Meet") : `${modeLabel(r.mode)}${r.room ? ` · ${r.room}` : ""}`}</span></li>
      </>}
    </ul>
    {r.agenda && <p className="mt-2.5 text-sm"><span className="font-semibold">Agenda: </span><span className="text-on-surface-variant">{r.agenda}</span></p>}
    {r.note && !requested && <p className="mt-2 text-sm"><span className="font-semibold">Note: </span><span className="text-on-surface-variant">{r.note}</span></p>}
    {status === "Declined" && <p className="mt-2 rounded-md bg-error-container/60 px-3 py-1.5 text-xs text-error">Declined{r.declineReason ? ` · ${r.declineReason}` : ""}</p>}
    {status === "Cancelled" && <p className="mt-2 rounded-md bg-error-container/60 px-3 py-1.5 text-xs text-error">Cancelled{r.cancelledBy ? ` by the ${r.cancelledBy}` : ""}{r.cancelReason ? ` · ${r.cancelReason}` : ""}</p>}
    {r.minutes && <p className="mt-2 text-sm text-on-surface-variant"><span className="font-semibold">Notes: </span>{r.minutes}</p>}
    {(onSchedule || onDecline || onCancel || onComplete) && <>
      <div aria-hidden className="min-h-3 flex-1" />
      <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/60 pt-3">
        {scheduled && !ended && virtual && r.link && <a href={r.link} target="_blank" rel="noopener noreferrer" className={cn(pill, "bg-secondary text-on-secondary hover:bg-secondary-container")}><Video size={14} />Open Meet</a>}
        {onSchedule && <Button size="sm" variant={requested ? "primary" : "outline"} className="!rounded-full" onClick={onSchedule}>{requested ? <><CalendarPlus size={14} />Schedule</> : <><Pencil size={14} />Reschedule</>}</Button>}
        {onComplete && <Button size="sm" variant="ghost" className="!rounded-full" onClick={onComplete}><Check size={14} />Mark done</Button>}
        {onDecline && <Button size="sm" variant="ghost" className="!rounded-full text-error" onClick={onDecline}><X size={14} />Decline</Button>}
        {onCancel && <Button size="sm" variant="ghost" className="!rounded-full text-error" onClick={onCancel}><X size={14} />Cancel</Button>}
      </div>
    </>}
  </article>;
}

function ScheduleDialog({ request, now, room, onClose, onSave }: {
  request: PtmRequest | null; now: number; room: string; onClose: () => void; onSave: (r: PtmRequest, f: ScheduleForm) => Promise<void>;
}) {
  const toast = useToast();
  const [f, setF] = useState<ScheduleForm | null>(null);
  const [shown, setShown] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0); // the real clock at the last Schedule press (`now` can be a minute old)
  const [busy, setBusy] = useState(false);
  const [forId, setForId] = useState<string | null>(null);
  if ((request?.id ?? null) !== forId) { setForId(request?.id ?? null); setF(request ? scheduleFormOf(request, now, room) : null); setShown(false); }
  const form = f ?? (request ? scheduleFormOf(request, now, room) : null);
  if (!request || !form) return null;
  const errors = shown ? scheduleErrors(form, Math.max(now, checkedAt)) : {};
  const set = <K extends keyof ScheduleForm>(k: K, v: ScheduleForm[K]) => setF({ ...form, [k]: v });
  const again = request.status === "Scheduled";
  const durations: number[] = (REQUEST_DURATIONS as readonly number[]).includes(form.mins) ? [...REQUEST_DURATIONS] : [...REQUEST_DURATIONS, form.mins].sort((a, b) => a - b);
  async function submit() {
    if (!request || !form) return;
    const at = Date.now();
    setShown(true); setCheckedAt(at);
    if (Object.keys(scheduleErrors(form, at)).length) return;
    setBusy(true);
    try { await onSave(request, form); } catch (error) { fail(toast, error, "Could not save the meeting"); } finally { setBusy(false); }
  }
  return <Modal open onClose={onClose} width="max-w-xl" title={again ? "Reschedule meeting" : "Schedule meeting"}
    subtitle={`${request.studentName || "Student"}${request.parentName ? ` · ${request.parentName}` : ""}${request.preferred ? ` · prefers ${request.preferred}` : ""}`}
    footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={busy} onClick={() => void submit()}>{again ? "Save changes" : "Schedule"}</Button></>}>
    <div className="space-y-4">
      {request.agenda && <p className="rounded-md bg-surface-container-low px-3 py-2 text-sm"><span className="font-semibold">Agenda: </span><span className="text-on-surface-variant">{request.agenda}</span></p>}
      <div role="group" aria-label="Mode" className="grid grid-cols-2 gap-2">
        {([["In-Person", "In person", MapPin], ["Virtual", "Online (Google Meet)", Video]] as const).map(([mode, label, Icon]) =>
          <button key={mode} type="button" aria-pressed={form.mode === mode} onClick={() => set("mode", mode)}
            className={cn("flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition",
              form.mode === mode ? "border-secondary bg-info-container text-secondary ring-2 ring-secondary/15" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low")}>
            <Icon size={16} />{label}</button>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Date" required error={errors.date}><Input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Time" required><Input type="time" value={form.time} onChange={(e) => set("time", e.target.value)} /></Field>
        <Field label="Duration" error={errors.mins}>
          <Select value={String(form.mins)} onChange={(e) => set("mins", Number(e.target.value))}>{durations.map((d) => <option key={d} value={d}>{d} min</option>)}</Select>
        </Field>
      </div>
      {form.mode === "Virtual"
        ? <div>
          <Field label="Google Meet link" required error={errors.link} hint="Create the meeting in Google Meet and paste its link">
            <Input value={form.link} maxLength={LINK_MAX} placeholder="https://meet.google.com/abc-defg-hij" onChange={(e) => set("link", e.target.value)} />
          </Field>
          <a href={MEET_NEW} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-secondary hover:underline"><ExternalLink size={12} />Create a Meet</a>
        </div>
        : <Field label="Room" required error={errors.room} hint="Where the parent should come"><Input value={form.room} maxLength={ROOM_MAX} placeholder="e.g. Room 204" onChange={(e) => set("room", e.target.value)} /></Field>}
      <Field label="Note to the parent" error={errors.note} hint={`Optional. ${form.note.length} / ${NOTE_MAX}`}>
        <Textarea value={form.note} onChange={(e) => set("note", e.target.value)} placeholder="e.g. Please bring the last test paper." />
      </Field>
    </div>
  </Modal>;
}

function ReasonDialog<T extends { id: string; studentName?: string; startMs?: number; start?: string }>({ target, title, label, cta, empty, placeholder, onClose, onConfirm }: {
  target: T | null; title: string; label: string; cta: string; empty: string; placeholder: string; onClose: () => void; onConfirm: (t: T, reason: string) => Promise<void>;
}) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [forId, setForId] = useState<string | null>(null);
  if ((target?.id ?? null) !== forId) { setForId(target?.id ?? null); setReason(""); setErr(""); }
  async function go() {
    if (!target) return;
    const e = reasonError(reason, empty);
    if (e) { setErr(e); return; }
    setBusy(true);
    try { await onConfirm(target, reason); } catch (error) { fail(toast, error, `Could not ${cta.toLowerCase()}`); } finally { setBusy(false); }
  }
  const when = target && startMsOf(target) ? ` · ${whenMs(startMsOf(target))}` : "";
  return <Modal open={!!target} onClose={onClose} title={title} subtitle={target ? `${target.studentName || "Student"}${when}` : undefined}
    footer={<><Button variant="ghost" onClick={onClose}>Keep</Button><Button variant="danger" disabled={busy} onClick={() => void go()}>{cta}</Button></>}>
    <Field label={label} required error={err || undefined} hint={`The parent is told, with this note. ${reason.length} / ${REASON_MAX}`}>
      <Textarea value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} placeholder={placeholder} />
    </Field>
  </Modal>;
}

function DoneDialog({ request, onClose, onDone }: { request: PtmRequest | null; onClose: () => void; onDone: (r: PtmRequest, minutes: string) => Promise<void> }) {
  const toast = useToast();
  const [minutes, setMinutes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [forId, setForId] = useState<string | null>(null);
  if ((request?.id ?? null) !== forId) { setForId(request?.id ?? null); setMinutes(""); setErr(""); }
  async function go() {
    if (!request) return;
    if (minutes.trim().length > MINUTES_MAX) { setErr(`At most ${MINUTES_MAX} characters`); return; }
    setBusy(true);
    try { await onDone(request, minutes); } catch (error) { fail(toast, error, "Could not update the meeting"); } finally { setBusy(false); }
  }
  return <Modal open={!!request} onClose={onClose} title="Mark meeting done" subtitle={request ? `${request.studentName || "Student"} · ${whenMs(startMsOf(request))}` : undefined}
    footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button disabled={busy} onClick={() => void go()}>Mark done</Button></>}>
    <Field label="Notes for the parent" error={err || undefined} hint={`Optional: what was discussed and agreed. The parent sees these. ${minutes.length} / ${MINUTES_MAX}`}>
      <Textarea value={minutes} onChange={(e) => { setMinutes(e.target.value); setErr(""); }} placeholder="Key points and follow-ups" />
    </Field>
  </Modal>;
}

const STATE_BADGE: Record<ReturnType<typeof bookingState>, [string, "brand" | "success" | "danger" | "neutral" | "warning"]> = {
  upcoming: ["Scheduled", "brand"], live: ["Now", "success"], ended: ["Held", "neutral"], attended: ["Attended", "success"], missed: ["Missed", "warning"], cancelled: ["Cancelled", "danger"],
};
const STATE_PTONE: Record<string, PortalTone> = { brand: "brand", success: "success", danger: "danger", neutral: "neutral", warning: "warning" };

/** An earlier slot booking (ptm_bookings): read-only history, plus Join / Cancel while it is still ahead. */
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
