"use client";
// Chat meetings (msg_meetings): schedule, reschedule and cancel a Google Meet from a parent conversation, each followed by
// a meeting card message in the thread (LocalMessageRepository.scheduleMeeting / rescheduleMeeting / cancelMeeting).
// Used by Parent messages (thread header) and Parent meetings (/me/meetings).
import { useState } from "react";
import { Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useAuth } from "@/lib/authContext";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { threadReadPatch, type ThreadDoc } from "../exams";
import {
  MEETING_TEXT, chatMeetingCancel, chatMeetingDoc, chatMeetingErrors, chatMeetingReschedule, chatMessageDoc, meetingCard,
  type ChatMeetingDoc, type ChatMeetingForm,
} from "./logic";

/** The teacher's chat meetings plus the writes behind Schedule / Reschedule / Cancel. */
export function useChatMeetings() {
  const { user } = useAuth();
  const { staffId, teaching, name } = useStaffProfile();
  const store = useCollection<ChatMeetingDoc>("msg_meetings", teaching, [["teacherId", "==", staffId]]);
  const messages = useCollection<{ id: string }>("msg_messages", teaching, [["teacherId", "==", staffId]]);
  const threads = useCollection<ThreadDoc>("msg_threads", teaching, [["teacherId", "==", staffId]]);
  const rows = store.rows.filter((m) => m.teacherId === staffId);
  const uid = user?.id ?? "";

  const post = async (thread: Pick<ThreadDoc, "id" | "studentId" | "teacherId" | "parentUids">, text: string, card: ReturnType<typeof meetingCard>, now: string) => {
    await messages.create(chatMessageDoc(thread, uid, name, text, now, { meeting: card }) as never);
    await threads.update(thread.id, threadReadPatch() as Partial<ThreadDoc>);
  };
  const schedule = async (thread: ThreadDoc, f: Omit<ChatMeetingForm, "threadId">) => {
    const now = new Date().toISOString();
    const saved = await store.create(chatMeetingDoc(thread, f, { uid, now }) as Omit<ChatMeetingDoc, "id">);
    await post(thread, MEETING_TEXT.scheduled, meetingCard(saved.id, saved, now), now);
    return saved;
  };
  const threadOf = (m: ChatMeetingDoc) => ({ id: m.threadId, studentId: m.studentId, teacherId: m.teacherId, parentUids: m.parentUids ?? [] });
  const reschedule = async (m: ChatMeetingDoc, f: Omit<ChatMeetingForm, "threadId">) => {
    const now = new Date().toISOString();
    const patch = chatMeetingReschedule(m, f);
    await store.update(m.id, patch as Partial<ChatMeetingDoc>);
    await post(threadOf(m), MEETING_TEXT.rescheduled, meetingCard(m.id, { ...m, ...patch }, now), now);
  };
  const cancel = async (m: ChatMeetingDoc) => {
    const now = new Date().toISOString();
    await store.update(m.id, chatMeetingCancel() as Partial<ChatMeetingDoc>);
    await post(threadOf(m), MEETING_TEXT.cancelled, meetingCard(m.id, { ...m, status: "cancelled" }, now), now);
  };
  return { rows, ready: store.ready, schedule, reschedule, cancel };
}

const pad = (n: number) => String(n).padStart(2, "0");
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/**
 * Schedule (or reschedule `existing`) a Google Meet with a thread's guardians. `threads` lists the conversations to pick
 * from when no `thread` is fixed. `onSubmit` does the writes; errors are shown by the caller (it throws).
 */
export function ChatMeetingDialog({ open, onClose, threads, thread, existing, busy, onSubmit }: {
  open: boolean; onClose: () => void; threads?: ThreadDoc[]; thread?: ThreadDoc; existing?: ChatMeetingDoc; busy?: boolean;
  onSubmit: (threadId: string, form: Omit<ChatMeetingForm, "threadId">) => void | Promise<void>;
}) {
  const blank = (): ChatMeetingForm => ({
    threadId: existing?.threadId ?? thread?.id ?? "", date: existing?.date ?? tomorrow(), time: existing?.time ?? "16:00",
    link: existing?.link ?? "", note: existing?.note ?? "",
  });
  const [f, setF] = useState<ChatMeetingForm>(blank);
  const [shown, setShown] = useState(false);
  const key = open ? `${existing?.id ?? ""}|${thread?.id ?? ""}` : null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (key !== openedFor) { // a fresh form each time the dialog opens
    setOpenedFor(key);
    if (key !== null) { setF(blank()); setShown(false); }
  }
  const errors = chatMeetingErrors(f, new Date());
  const err = (k: keyof ChatMeetingForm) => (shown ? errors[k] : undefined);
  const set = (k: keyof ChatMeetingForm) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = () => {
    setShown(true);
    if (Object.keys(errors).length) return;
    const { threadId, ...rest } = f;
    void onSubmit(threadId, rest);
  };
  const fixed = existing || thread;
  return <Modal open={open} onClose={onClose} title={existing ? "Reschedule meeting" : "Schedule meeting"}
    subtitle={fixed ? `With the guardians of ${(thread ?? threads?.find((t) => t.id === f.threadId))?.studentName ?? existing?.studentName ?? "the student"}` : "A Google Meet with a student's guardians"}
    footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button onClick={submit} disabled={busy}>{existing ? "Reschedule" : "Schedule"}</Button></>}>
    <div className="space-y-4">
      {!fixed && <Field label="Conversation" required error={err("threadId")}>
        <Select value={f.threadId} onChange={set("threadId")}>
          <option value="">Select a parent conversation</option>
          {(threads ?? []).map((t) => <option key={t.id} value={t.id}>{t.studentName || t.studentId}{t.guardian ? ` · ${t.guardian}` : ""}</option>)}
        </Select>
      </Field>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" required error={err("date")}><Input type="date" value={f.date} onChange={set("date")} /></Field>
        <Field label="Time" required error={err("time")}><Input type="time" value={f.time} onChange={set("time")} /></Field>
      </div>
      <Field label="Google Meet link" required error={err("link")} hint="Create the meeting in Google Meet and paste its link">
        <Input value={f.link} placeholder="https://meet.google.com/abc-defg-hij" onChange={set("link")} />
      </Field>
      <Field label="Note" error={err("note")}><Textarea value={f.note} placeholder="Optional: what you would like to discuss" onChange={set("note")} /></Field>
    </div>
  </Modal>;
}
