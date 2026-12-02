"use client";
// Staff portal › Parent messages: the teacher's msg_threads (teacherId == staffId) with the guardians of her students,
// the messages of a thread (msg_messages, listed by teacherId and grouped client-side), sending (create a message +
// reset the own unread counter, the only thread update a teacher may write) and starting a thread with a student who
// has a parent login (thr_{studentId}_{staffId}, parentUids = the student's guardianUids). Mirrors MessagesAdapter.
// Photos and files go up to Storage `chat/{threadId}/…` first and travel as the message's `attachment` map (one file per
// message, the text with the first); meeting cards (`meeting`) show inline and a Google Meet can be scheduled from the
// thread header. `?thread=` opens a conversation (links from notifications).
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarPlus, Download, FileText, MessageCircleMore, MessagesSquare, Mic, Paperclip, Plus, SendHorizontal, Video, X } from "lucide-react";
import { Avatar, Badge, Button, Field, Modal, Select, Textarea, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PortalHeader, Surface } from "@/components/portal/kit";
import { EmptyBlock } from "../behaviour/bits";
import { useAuth } from "@/lib/authContext";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { useNow } from "@/lib/useNow";
import { classIdLabel } from "@/lib/academicStreams";
import { messageableStudents, myClassIds, threadDoc, threadIdOf, threadMessages, threadReadPatch, threadRole, type StudentDoc, type ThreadDoc } from "../exams";
import { ChatMeetingDialog, useChatMeetings } from "./chatMeetings";
import {
  CHAT_ACCEPT, MAX_FILES_PER_SEND, attachmentOf, chatFileProblem, chatMessageDoc, meetingWhen, messagePreview, outgoingMessages, sizeLabel,
  type ChatAttachment, type ChatMeetingCard, type ChatMessage,
} from "./logic";
import { uploadChatFile } from "./upload";

type Teaching = { id: string; teacherId?: string; classId?: string; subject?: string };
const when = (iso: string) => (iso ? iso.slice(0, 16).replace("T", " ") : "");

export function MessagesView() {
  const toast = useToast();
  const { user } = useAuth();
  const params = useSearchParams();
  const { staffId, teaching, name, record } = useStaffProfile();
  const threadStore = useCollection<ThreadDoc>("msg_threads", teaching, [["teacherId", "==", staffId]]);
  const messageStore = useCollection<ChatMessage>("msg_messages", teaching, [["teacherId", "==", staffId]]);
  // the queries already carry the rules' teacherId filter; keep the same guard client-side
  const threads = { ...threadStore, rows: threadStore.rows.filter((t) => t.teacherId === staffId) };
  const messages = { ...messageStore, rows: messageStore.rows.filter((m) => m.teacherId === staffId) };
  const students = useCollection<StudentDoc>("students", teaching);
  const classes = useCollection<{ id: string; classTeacherId?: string }>("classes", teaching);
  const assignments = useCollection<Teaching>("assignments", teaching, [["teacherId", "==", staffId]]);
  const periods = useCollection<Teaching>("ops_periods", teaching, [["teacherId", "==", staffId]]);
  const meetings = useChatMeetings();
  const now = useNow();
  const [selectedId, setSelectedId] = useState<string | null>(() => params.get("thread"));
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [composing, setComposing] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [newStudentId, setNewStudentId] = useState("");
  const [firstText, setFirstText] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const selected = selectedId ? threads.rows.find((t) => t.id === selectedId) : undefined;
  const thread = selected ? threadMessages(messages.rows, selected.id) as ChatMessage[] : [];
  const unreadSelected = selected?.unreadTeacher ?? 0;

  // a thread opened from the URL (or showing new parent messages while open) is read on this side
  useEffect(() => {
    if (!selected || !unreadSelected) return;
    threads.update(selected.id, threadReadPatch() as Partial<ThreadDoc>).catch(() => {});
  }, [selected?.id, unreadSelected]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [selectedId, thread.length]);

  if (!teaching) return <EmptyBlock icon={MessagesSquare} title="Only teachers message parents" hint="Parent conversations belong to the student's teachers." />;

  const studentOf = (t: ThreadDoc) => students.rows.find((s) => s.id === t.studentId);
  const nameOf = (t: ThreadDoc) => t.studentName || studentOf(t)?.name || t.studentId;
  const lastOf = (t: ThreadDoc) => { const ms = threadMessages(messages.rows, t.id) as ChatMessage[]; return ms[ms.length - 1]; };
  const sorted = [...threads.rows].sort((a, b) => (lastOf(b)?.at ?? b.updatedAt ?? "").localeCompare(lastOf(a)?.at ?? a.updatedAt ?? ""));
  const classIds = myClassIds(staffId, assignments.rows, periods.rows, classes.rows);
  const candidates = messageableStudents(students.rows, classIds);
  const fail = (error: unknown, fallback: string) => toast(error instanceof Error && error.message ? error.message : fallback, "error");
  // like the app's ChatMeeting.past: a meeting stays "upcoming" until an hour after its start
  const upcoming = selected ? meetings.rows
    .filter((m) => m.threadId === selected.id && m.status !== "cancelled" && new Date(`${m.date}T${m.time}:00`).getTime() + 3600e3 > now)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)) : [];

  const open = (t: ThreadDoc) => { setSelectedId(t.id); setText(""); setFiles([]); };
  const sendTo = async (t: ThreadDoc, body: string, attachments: ChatAttachment[] = []) => {
    for (const out of outgoingMessages(body, attachments)) {
      await messages.create(chatMessageDoc(t, user?.id ?? "", name, out.text, new Date().toISOString(), { attachment: out.attachment }) as ChatMessage);
    }
    // the reply is read on this side: reset the own counter (also stamps updatedAt / updatedBy on the thread)
    await threads.update(t.id, threadReadPatch());
  };
  const pick = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const bad = picked.map(chatFileProblem).find(Boolean);
    if (bad) toast(bad, "error");
    const ok = picked.filter((f) => !chatFileProblem(f));
    setFiles((cur) => {
      const next = [...cur, ...ok];
      if (next.length > MAX_FILES_PER_SEND) toast(`Send up to ${MAX_FILES_PER_SEND} files at a time`, "error");
      return next.slice(0, MAX_FILES_PER_SEND);
    });
    if (picker.current) picker.current.value = "";
  };
  const send = async () => {
    if (!selected || (!text.trim() && !files.length)) return;
    setBusy(true);
    try {
      const uploaded: ChatAttachment[] = [];
      for (const f of files) uploaded.push(await uploadChatFile(selected.id, f));
      await sendTo(selected, text, uploaded);
      setText(""); setFiles([]);
    } catch (error) { fail(error, "Could not send the message"); }
    finally { setBusy(false); }
  };
  const startThread = async () => {
    const student = candidates.find((s) => s.id === newStudentId);
    if (!student) return toast("Pick a student", "error");
    if (student.blocked) return toast(student.blocked, "error");
    setBusy(true);
    try {
      const id = threadIdOf(student.id, staffId);
      let t = threads.rows.find((row) => row.id === id);
      if (!t) {
        const now = new Date().toISOString();
        const role = threadRole(student.classId ?? "", staffId, classes.rows, assignments.rows, record?.subjects || record?.department || "Teacher");
        t = await threads.create({ id, ...threadDoc(student, staffId, name, role, now) } as ThreadDoc);
      }
      if (firstText.trim()) await sendTo(t, firstText);
      setComposing(false); setNewStudentId(""); setFirstText("");
      setSelectedId(id); setText(""); setFiles([]);
      toast(firstText.trim() ? "Message sent" : "Conversation started");
    } catch (error) { fail(error, "Could not start the conversation"); }
    finally { setBusy(false); }
  };
  const schedule = async (threadId: string, form: Parameters<typeof meetings.schedule>[1]) => {
    const t = threads.rows.find((row) => row.id === threadId);
    if (!t) return;
    setBusy(true);
    try { await meetings.schedule(t, form); setScheduling(false); toast("Meeting scheduled"); }
    catch (error) { fail(error, "Could not schedule the meeting"); }
    finally { setBusy(false); }
  };

  const unreadTotal = threads.rows.reduce((n, t) => n + (t.unreadTeacher ?? 0), 0);

  return <div className="space-y-5">
    <PortalHeader title="Parent messages" icon={MessagesSquare} eyebrow="Students & parents" subtitle="Conversations with the guardians of your students."
      actions={<Button className="!rounded-full" onClick={() => setComposing(true)}><Plus size={16} />New thread</Button>} />
    <Surface className="grid h-[calc(100dvh-13rem)] min-h-[32rem] overflow-hidden lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <aside className={cn("flex min-h-0 flex-col border-outline-variant/80 lg:border-r", selected && "hidden lg:flex")}>
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant/70 px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold">Conversations</h2>
            <p className="text-xs text-on-surface-variant">{threads.rows.length} {threads.rows.length === 1 ? "family" : "families"}{unreadTotal ? ` · ${unreadTotal} unread` : ""}</p>
          </div>
        </div>
        <div className="portal-scroll min-h-0 flex-1 overflow-y-auto p-2">
          {!threads.ready ? <p className="p-4 text-sm text-on-surface-variant">Loading…</p>
            : !sorted.length ? <EmptyBlock card={false} icon={MessageCircleMore} title="No conversations yet" hint="Start a thread with a student's guardian." />
            : <ul className="space-y-0.5">
              {sorted.map((t) => {
                const last = lastOf(t);
                const unread = t.unreadTeacher ?? 0;
                const on = t.id === selectedId;
                return <li key={t.id}>
                  <button type="button" aria-label={`Open thread with ${nameOf(t)}`} onClick={() => open(t)}
                    className={cn("flex w-full cursor-pointer items-start gap-3 rounded-md px-2.5 py-2.5 text-left transition-colors", on ? "bg-info-container" : "hover:bg-surface-container-low")}>
                    <span className="relative shrink-0"><Avatar name={nameOf(t)} size={42} />
                      {unread > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-secondary ring-2 ring-surface-container-lowest" />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className={cn("truncate", unread ? "font-bold" : "font-semibold")}>{nameOf(t)}</p>
                        <span className="shrink-0 text-[11px] text-outline">{when(last?.at ?? t.updatedAt ?? "")}</span>
                      </div>
                      <p className="truncate text-xs text-on-surface-variant">{[t.classId && classIdLabel(t.classId), t.guardian || studentOf(t)?.guardian].filter(Boolean).join(" · ")}</p>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        {last ? <p className={cn("min-w-0 truncate text-xs", unread ? "font-medium text-on-surface" : "text-outline")}>{last.from === "teacher" ? "You: " : ""}{messagePreview(last)}</p> : <span />}
                        {unread > 0 && <span aria-label={`${unread} unread from ${nameOf(t)}`}><Badge tone="brand" className="!bg-secondary !text-on-secondary">{unread}</Badge></span>}
                      </div>
                    </div>
                  </button>
                </li>;
              })}
            </ul>}
        </div>
      </aside>
      <section aria-label="Conversation" className={cn("flex min-h-0 min-w-0 flex-col", !selected && "hidden lg:flex")}>
        {!selected ? <div className="grid flex-1 place-items-center bg-surface-container-low"><EmptyBlock card={false} icon={MessagesSquare} tone="brand" title="Select a conversation" hint="Messages with the guardian appear here." /></div>
          : <>
            <div className="flex items-center gap-3 border-b border-outline-variant/70 px-3 py-3 sm:px-4">
              <button type="button" onClick={() => setSelectedId(null)} aria-label="All conversations" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-on-surface-variant hover:bg-surface-container lg:hidden"><ArrowLeft size={18} /></button>
              <Avatar name={nameOf(selected)} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{nameOf(selected)}</p>
                <p className="truncate text-xs text-on-surface-variant">{[selected.classId && classIdLabel(selected.classId), selected.guardian || studentOf(selected)?.guardian, selected.role].filter(Boolean).join(" · ")}</p>
              </div>
              <Button variant="outline" size="sm" className="!rounded-full" onClick={() => setScheduling(true)}><CalendarPlus size={14} /><span className="max-sm:sr-only">Schedule meeting</span></Button>
            </div>
            {upcoming[0] && <div className="flex flex-wrap items-center gap-2 border-b border-outline-variant/70 bg-info-container px-4 py-2 text-sm" aria-label="Upcoming meeting">
              <Video size={16} className="text-secondary" />
              <span className="min-w-0 flex-1 truncate"><span className="font-semibold">Upcoming meeting</span> · {meetingWhen(upcoming[0].date, upcoming[0].time)}</span>
              <a href={upcoming[0].link} target="_blank" rel="noreferrer" className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-on-secondary">Join</a>
            </div>}
            <ul className="portal-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-surface-container-low px-3 py-4 sm:px-5" aria-label="Messages">
              {!thread.length && <li className="mx-auto w-fit rounded-full bg-surface-container-lowest px-4 py-1.5 text-sm text-on-surface-variant shadow-card">No messages yet. Say hello.</li>}
              {thread.map((m) => {
                const mine = m.from === "teacher";
                const att = attachmentOf(m);
                const card = m.meeting && typeof m.meeting === "object" ? m.meeting : undefined;
                return <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] px-3.5 py-2.5 text-sm shadow-[0_1px_2px_rgb(15_23_42/0.06)] sm:max-w-[70%]",
                    mine ? "rounded-[18px] rounded-br-md bg-secondary text-on-secondary" : "rounded-[18px] rounded-bl-md border border-outline-variant/70 bg-surface-container-lowest text-on-surface")}>
                    {att && <AttachmentView a={att} />}
                    {card && <MeetingCardView m={card} live={meetings.rows.find((x) => x.id === card.id)} />}
                    {m.text && <p className={cn("whitespace-pre-wrap break-words", (att || card) && "mt-1.5")}>{m.text}</p>}
                    <p className={cn("mt-1 text-right text-[10.5px]", mine ? "text-white/70" : "text-outline")}>{mine ? "You" : m.name || selected.guardian || "Parent"} · {when(m.at)}</p>
                  </div>
                </li>;
              })}
              <li ref={endRef} aria-hidden className="list-none" />
            </ul>
            {files.length > 0 && <ul aria-label="Files to send" className="flex flex-wrap gap-2 border-t border-outline-variant/70 px-3 pt-3">
              {files.map((f, i) => <li key={`${f.name}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-full bg-info-container py-1 pr-1 pl-3 text-xs text-secondary">
                <span className="truncate font-medium">{f.name}</span><span className="shrink-0 text-on-surface-variant">{sizeLabel(f.size)}</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} className="cursor-pointer rounded-full p-0.5 hover:bg-white"><X size={12} /></button>
              </li>)}
            </ul>}
            <div className="flex items-end gap-2 border-t border-outline-variant/70 p-2.5 sm:p-3">
              <input ref={picker} type="file" multiple accept={CHAT_ACCEPT} className="hidden" aria-label="Attach files" onChange={(e) => pick(e.target.files)} />
              <Button variant="ghost" className="!size-11 shrink-0 !rounded-full !px-0" aria-label="Attach photos or files" title="Attach photos or files" onClick={() => picker.current?.click()} disabled={busy}><Paperclip size={18} /></Button>
              <Textarea aria-label="Message" value={text} placeholder="Write a message to the guardian…" rows={1} className="max-h-40 !min-h-11 resize-none !rounded-[22px] !bg-surface-container-low !px-4 !py-2.5" onChange={(e) => setText(e.target.value)} />
              <Button className="!h-11 shrink-0 !rounded-full" onClick={send} disabled={busy || (!text.trim() && !files.length)}><SendHorizontal size={16} aria-hidden /><span className="max-sm:sr-only">{busy && files.length ? "Sending…" : "Send"}</span></Button>
            </div>
          </>}
      </section>
    </Surface>
    <Modal open={composing} onClose={() => setComposing(false)} title="New thread" subtitle="Message the guardian of one of your students"
      footer={<><Button variant="ghost" onClick={() => setComposing(false)}>Close</Button><Button onClick={startThread} disabled={busy}>Start</Button></>}>
      <div className="space-y-4">
        <Field label="Student" required hint="Guardians without a parent app login cannot be messaged yet">
          <Select value={newStudentId} onChange={(e) => setNewStudentId(e.target.value)}>
            <option value="">Select student</option>
            {candidates.map((s) => <option key={s.id} value={s.id} disabled={!!s.blocked}>{s.name} · {s.classId ? classIdLabel(s.classId) : ""}{s.blocked ? ` (${s.blocked})` : ""}</option>)}
          </Select>
        </Field>
        <Field label="First message"><Textarea value={firstText} placeholder="Optional" onChange={(e) => setFirstText(e.target.value)} /></Field>
      </div>
    </Modal>
    <ChatMeetingDialog open={scheduling && !!selected} onClose={() => setScheduling(false)} thread={selected} busy={busy} onSubmit={schedule} />
  </div>;
}

/** A photo inline (opens full size), a voice note as a player, anything else as a download chip. */
function AttachmentView({ a }: { a: ChatAttachment }) {
  if (a.kind === "image") return <a href={a.url} target="_blank" rel="noreferrer" aria-label={`Open photo ${a.name}`} className="block">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={a.url} alt={a.name} loading="lazy" className="max-h-64 w-full rounded-xl object-cover" />
  </a>;
  if (a.kind === "audio") return <div className="space-y-1">
    <p className="flex items-center gap-1.5 text-xs font-semibold"><Mic size={14} />Voice note</p>
    <audio controls src={a.url} className="w-56 max-w-full" aria-label={`Voice note ${a.name}`} />
  </div>;
  return <a href={a.url} target="_blank" rel="noreferrer" download={a.name} aria-label={`Download ${a.name}`}
    className="flex min-w-0 items-center gap-2.5 rounded-xl border border-outline-variant/60 bg-surface-container-lowest px-2.5 py-2 text-on-surface hover:border-secondary/50">
    <FileText size={20} className="shrink-0 text-secondary" />
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.name}</span><span className="text-xs text-outline">{sizeLabel(a.bytes) || a.contentType}</span></span>
    <Download size={16} className="shrink-0 text-outline" />
  </a>;
}

/** The meeting a message announces, with its current state from msg_meetings when known. */
function MeetingCardView({ m, live }: { m: ChatMeetingCard; live?: { date: string; time: string; link: string; status: string } }) {
  const cur = live ?? m;
  const cancelled = cur.status === "cancelled";
  return <div className="rounded-xl border border-outline-variant/60 bg-surface-container-lowest p-3 text-on-surface" aria-label="Meeting card">
    <p className="flex items-center gap-1.5 text-xs font-semibold text-secondary"><Video size={14} />Google Meet{cancelled && <Badge tone="danger">Cancelled</Badge>}</p>
    <p className={`mt-1 font-semibold ${cancelled ? "line-through opacity-70" : ""}`}>{meetingWhen(cur.date, cur.time)}</p>
    {m.note && <p className="text-xs text-on-surface-variant">{m.note}</p>}
    {!cancelled && cur.link && <a href={cur.link} target="_blank" rel="noreferrer" className="mt-1.5 inline-block text-xs font-semibold text-secondary underline">Join meeting</a>}
  </div>;
}
