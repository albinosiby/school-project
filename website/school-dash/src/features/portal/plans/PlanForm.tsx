"use client";
// /me/plans/new and /me/plans/{id}/edit (lesson_plan_edit_screen.dart): class & subject, the chapter, learning outcomes,
// sessions (dated from the teacher's timetable; each one planned with a focus, steps with minutes and homework) and
// files. "Save draft" keeps it to the teacher; "Save plan" publishes it. Written the way the app's LessonPlanSaved does.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BookOpenText, CalendarClock, CalendarRange, CalendarX2, Check, FileText, GraduationCap, Image as ImageIcon, ListPlus, Lock, NotebookPen, Paperclip, Plus, Repeat, Target, Upload, X, type LucideIcon } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, LoadingSkeleton, Modal, Select, Textarea, useToast } from "@/components/ui";
import { IconTile, PortalHeader, Surface } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { labelToClassId } from "@/lib/academicStreams";
import { classIdLabel } from "../teaching";
import { todayIso } from "../shared";
import { ACCEPT, splitBySize } from "../assignments/logic";
import { usePlans } from "./usePlans";
import { uploadPlanFile } from "./upload";
import {
  addSessions, addSessionsMessage, formOf, newPlanBody, newPlanId, periodPassed, periodsSummary, planCode, planWrite, redate, savedPlan, sessionDay, sessionMins,
  sizeLabel, slotLabel, slotsFor, validatePlan, type BellSlot, type FileRef, type FormErrors, type Plan, type PlanForm as Form, type Session,
} from "./logic";

export function PlanForm({ editId }: { editId?: string }) {
  const p = usePlans();
  if (!p.data.teaching) return <EmptyState title="Only teachers have lesson plans" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!p.ready) return <LoadingSkeleton variant="form" label="Loading…" />;
  const existing = editId ? p.plans.find((x) => x.id === editId) : undefined;
  if (editId && !existing) return <Surface><EmptyState title="Lesson plan not found" hint="It may have been deleted." action={<Link href="/me/plans" className="text-sm font-semibold text-secondary">Back to lesson plans</Link>} /></Surface>;
  return <FormBody key={existing?.id ?? "new"} existing={existing} ctx={p} />;
}

type Ctx = ReturnType<typeof usePlans>;
const MINUTES = [5, 10, 15, 20, 25, 30, 40];

function FormBody({ existing, ctx }: { existing?: Plan; ctx: Ctx }) {
  const toast = useToast();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const { data, store, plans, bells, classes } = ctx;
  const [form, setForm] = useState<Form>(() => existing
    ? { ...formOf(existing), classId: existing.classId || (existing.cls ? labelToClassId(existing.cls) : "") }
    : { classId: classes[0] ?? "", subject: data.subjectsFor(classes[0] ?? "")[0] ?? "", title: "", chapter: "", summary: "", outcomes: [], sessions: [], attachments: [] });
  const [outcome, setOutcome] = useState("");
  const [picked, setPicked] = useState<File[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const today = todayIso();
  const classOptions = form.classId && !classes.includes(form.classId) ? [form.classId, ...classes] : classes;
  const subjects = data.subjectsFor(form.classId);
  const subjectOptions = form.subject && !subjects.includes(form.subject) ? [form.subject, ...subjects] : subjects;
  const cls = existing && existing.classId === form.classId ? existing.cls || classIdLabel(form.classId) : classIdLabel(form.classId);
  const slots = slotsFor(data.periods, form.classId, form.subject);
  const skip = (d: string, s: string) => periodPassed(d, s, bells, new Date());
  const mins = form.sessions.reduce((a, s) => a + sessionMins(s), 0);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v, ...(k === "classId" ? { subject: data.subjectsFor(v as string).includes(f.subject) ? f.subject : data.subjectsFor(v as string)[0] ?? "" } : {}) }));
    setErrors((e) => ({ ...e, [k === "subject" ? "classId" : k]: undefined }));
  };

  function addOutcome() {
    const t = outcome.trim();
    if (!t) return;
    set("outcomes", [...form.outcomes, t]);
    setOutcome("");
  }
  function add(n: number) {
    const r = addSessions(form.sessions, n, { periods: slots, today, skip });
    set("sessions", r.sessions);
    const msg = addSessionsMessage(n, r.dated, form.subject, cls);
    if (msg) toast(msg);
  }
  function refill() {
    const next = redate(form.sessions, { periods: slots, today, skip });
    if (!next) { toast(`No ${form.subject} periods for ${cls} in your timetable.`); return; }
    set("sessions", next);
  }
  function addFiles(list: FileList | null) {
    const { ok, skipped } = splitBySize([...(list ?? [])]);
    setPicked((p) => [...p, ...ok]);
    if (skipped) toast(`${skipped} file(s) over 15 MB were skipped`, "error");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function save(draft: boolean) {
    const outcomes = outcome.trim() ? [...form.outcomes, outcome.trim()] : form.outcomes;
    if (outcome.trim()) { setForm((f) => ({ ...f, outcomes })); setOutcome(""); }
    const f = { ...form, outcomes };
    const e = validatePlan(f, draft);
    setErrors(e);
    if (e.classId) { toast(e.classId, "error"); return; }
    if (e.title || e.sessions) { toast("Please fix the highlighted fields", "error"); return; }
    setBusy(true);
    try {
      const added: FileRef[] = [];
      for (const file of picked) { try { added.push(await uploadPlanFile(file, data.user?.id)); } catch { /* counted below */ } }
      if (added.length < picked.length) {
        toast(`${picked.length - added.length} file(s) could not be uploaded`, "error");
        if (!added.length) { setBusy(false); return; }
      }
      const plan = savedPlan({ ...f, attachments: [...f.attachments, ...added] }, { existing, draft, clsLabel: cls });
      let id = plan.id;
      if (!id) {
        id = newPlanId();
        await store.create({ id, ...newPlanBody({ ...plan, code: planCode(plans, plan) }, data.staffId) });
      } else {
        await store.update(id, planWrite(plan, data.staffId));
      }
      toast(draft ? "Saved as draft" : "Lesson plan saved");
      router.push(`/me/plans/${id}`);
    } catch {
      toast("Could not save the lesson plan. Check your connection.", "error");
      setBusy(false);
    }
  }

  const backHref = existing ? `/me/plans/${existing.id}` : "/me/plans";
  const files = form.attachments.length + picked.length;
  const current = editing === null ? null : form.sessions[editing] ?? null;
  return <div className="mx-auto max-w-3xl space-y-5 pb-4">
    <PortalHeader title={existing ? "Edit lesson plan" : "New lesson plan"} icon={NotebookPen} back={{ href: backHref, label: existing ? "Back to the plan" : "Back to lesson plans" }}
      subtitle={existing?.code || (form.classId ? `Class ${cls}${form.subject ? ` • ${form.subject}` : ""}` : undefined)} />

    <Block n={1} icon={GraduationCap} title="Class & subject">
      {!classOptions.length ? <p className="text-sm text-on-surface-variant">No classes assigned to you yet</p>
        : <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Class" error={errors.classId}>
            <Select value={form.classId} onChange={(e) => set("classId", e.target.value)} disabled={busy}>
              {classOptions.map((c) => <option key={c} value={c}>{classIdLabel(c)}</option>)}
            </Select>
          </Field>
          <Field label="Subject">
            <Select value={form.subject} onChange={(e) => set("subject", e.target.value)} disabled={busy || !subjectOptions.length}>
              {!subjectOptions.length && <option value="">Choose</option>}
              {subjectOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
        </div>}
      {classOptions.length > 0 && <p className={cn("mt-3 flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium", slots.length ? "bg-info-container/60 text-secondary" : "bg-warning-container text-warning")}>
        {slots.length ? <CalendarClock size={14} /> : <CalendarX2 size={14} />}
        <span className="truncate">{slots.length ? `Your periods: ${periodsSummary(slots)}` : "Not in your timetable — you will pick session dates"}</span>
      </p>}
    </Block>

    <Block n={2} icon={BookOpenText} title="Chapter">
      <div className="space-y-3">
        <Field label="Title" required error={errors.title}><Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Chapter title, e.g. Quadratic Equations" className="text-base font-semibold" /></Field>
        <Field label="Textbook reference"><Input value={form.chapter} onChange={(e) => set("chapter", e.target.value)} placeholder="e.g. NCERT Ch 4" /></Field>
        <Field label="Summary"><Textarea rows={3} value={form.summary} onChange={(e) => set("summary", e.target.value)} placeholder="Short summary (optional)" /></Field>
      </div>
    </Block>

    <Block n={3} icon={Target} title="Learning outcomes" trailing={form.outcomes.length ? String(form.outcomes.length) : undefined}>
      {form.outcomes.length > 0 && <ol className="mb-2 space-y-1.5">{form.outcomes.map((o, i) => <li key={i} className="flex items-start gap-2.5 rounded-md bg-surface-container-low py-1.5 pr-1 pl-2.5">
        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-info-container text-[11px] font-bold text-secondary">{i + 1}</span>
        <span className="min-w-0 flex-1 pt-0.5 text-sm">{o}</span>
        <button type="button" aria-label={`Remove outcome ${i + 1}`} onClick={() => set("outcomes", form.outcomes.filter((_, j) => j !== i))} className="cursor-pointer rounded p-1 text-on-surface-variant hover:bg-surface-container"><X size={15} /></button>
      </li>)}</ol>}
      <InlineAdd value={outcome} onChange={setOutcome} onAdd={addOutcome} placeholder="Students will be able to…" label="Add outcome" />
    </Block>

    <Block n={4} icon={CalendarRange} title="Sessions" trailing={form.sessions.length ? `${form.sessions.length}${mins > 0 ? ` · ${mins} min` : ""}` : undefined}>
      {!form.sessions.length ? <p className="mb-3 text-sm text-on-surface-variant">One session = one class period of this chapter. Add as many as you need; each takes your next period. Open one to plan it.</p>
        : <ul aria-label="Sessions" className="mb-3 divide-y divide-outline-variant/80 overflow-hidden rounded-md border border-outline-variant/80">
          {form.sessions.map((s, i) => <SessionRow key={s.id} s={s} n={i + 1} bells={bells} onOpen={() => setEditing(i)}
            onRemove={s.status === "taught" ? undefined : () => set("sessions", form.sessions.filter((_, j) => j !== i))} />)}
        </ul>}
      {errors.sessions && <p className="mb-2 text-xs text-error">{errors.sessions}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => add(1)}><Plus size={14} />Add a session</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => add(5)}><ListPlus size={14} />Add 5</Button>
        {form.sessions.some((s) => s.status === "planned") && slots.length > 0 && <Button type="button" variant="outline" size="sm" onClick={refill}><Repeat size={14} />Re-date</Button>}
      </div>
    </Block>

    <Block n={5} icon={Paperclip} title="Files" trailing={files ? String(files) : undefined}>
      {files > 0 && <ul className="mb-2 space-y-1.5">
        {form.attachments.map((f, i) => <FileRow key={`a${i}`} name={f.name} sub={f.size} image={f.kind === "image" || (f.contentType ?? "").startsWith("image/")} disabled={busy}
          onRemove={() => set("attachments", form.attachments.filter((_, j) => j !== i))} />)}
        {picked.map((f, i) => <FileRow key={`p${i}`} name={f.name} sub={`${sizeLabel(f.size)} · uploads on save`} image={f.type.startsWith("image/")} isNew disabled={busy}
          onRemove={() => setPicked((p) => p.filter((_, j) => j !== i))} />)}
      </ul>}
      <button type="button" onClick={() => fileInput.current?.click()} disabled={busy}
        className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed border-outline-variant bg-surface-container-low px-4 py-5 text-sm text-on-surface-variant transition-colors hover:border-secondary hover:text-secondary disabled:opacity-50">
        <Upload size={22} className="text-secondary" /><span className="font-semibold">Attach files</span><span className="text-xs">Images, PDF, Word, Excel, PowerPoint • up to 15 MB each</span>
      </button>
      <input ref={fileInput} type="file" multiple accept={ACCEPT} aria-label="Attach files" className="hidden" onChange={(e) => addFiles(e.target.files)} />
    </Block>

    <div className="sticky bottom-3 z-10 flex items-center gap-2 rounded-xl border border-outline-variant/80 bg-surface-container-lowest/95 p-3 shadow-pop backdrop-blur">
      <p className="hidden min-w-0 flex-1 truncate text-sm text-on-surface-variant sm:block"><span className="font-semibold text-on-surface">{form.sessions.length} session{form.sessions.length === 1 ? "" : "s"}</span>{mins > 0 ? ` • ${mins} min planned` : ""}{files ? ` • ${files} file${files === 1 ? "" : "s"}` : ""}</p>
      <Button variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => save(true)}>Save draft</Button>
      <Button className="flex-[2] sm:flex-none" disabled={busy} onClick={() => save(false)}><Check size={16} />{busy ? (picked.length ? "Uploading…" : "Saving…") : "Save plan"}</Button>
    </div>

    <Modal open={!!current} onClose={() => setEditing(null)} title={`Session ${(editing ?? 0) + 1}`}
      subtitle={current ? [current.date ? sessionDay(current.date, today) : "", slotLabel(current.slot, bells)].filter(Boolean).join(" · ") || undefined : undefined}>
      {current && <SessionEditor key={current.id} session={current} bells={bells} today={today}
        onSave={(next) => { set("sessions", form.sessions.map((s, j) => (j === editing ? next : s))); setEditing(null); }} />}
    </Modal>
  </div>;
}

/** a numbered step card (the app's form section): number, icon tile, title and a trailing count */
function Block({ n, icon, title, trailing, children }: { n: number; icon: LucideIcon; title: string; trailing?: string; children: React.ReactNode }) {
  return <Surface className="p-4 sm:p-5" role="group" aria-label={title}>
    <div className="mb-4 flex items-center gap-3">
      <span className="relative">
        <IconTile icon={icon} size={38} />
        <span aria-hidden className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-secondary text-[10px] font-bold text-on-secondary ring-2 ring-surface-container-lowest">{n}</span>
      </span>
      <h2 className="min-w-0 flex-1 truncate text-[15px] font-bold text-on-surface">{title}</h2>
      {trailing && <span className="shrink-0 rounded-full bg-surface-container px-2.5 py-0.5 text-xs font-semibold text-on-surface-variant">{trailing}</span>}
    </div>
    {children}
  </Surface>;
}

/** one input with a round add button: type and press it (or Enter) to append a line */
function InlineAdd({ value, onChange, onAdd, placeholder, label }: { value: string; onChange: (v: string) => void; onAdd: () => void; placeholder: string; label: string }) {
  const ready = !!value.trim();
  return <div className={cn("flex items-center gap-2 rounded-lg border bg-surface-container-lowest py-1 pr-1 pl-3", ready ? "border-secondary" : "border-outline-variant")}>
    <input value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onAdd(); } }}
      placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none" />
    <button type="button" aria-label={label} disabled={!ready} onClick={onAdd}
      className={cn("grid size-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors", ready ? "bg-secondary text-on-secondary" : "bg-surface-container text-outline")}><Plus size={17} /></button>
  </div>;
}

const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
function SessionRow({ s, n, bells, onOpen, onRemove }: { s: Session; n: number; bells: BellSlot[]; onOpen: () => void; onRemove?: () => void }) {
  const d = s.date ? new Date(`${s.date}T12:00:00`) : null;
  const dated = !!d && !Number.isNaN(d.getTime());
  const mins = sessionMins(s);
  return <li className="flex items-center gap-3 bg-surface-container-lowest pr-1">
    <button type="button" onClick={onOpen} aria-label={`Plan session ${n}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-3 text-left hover:bg-surface-container-low">
      <span className={cn("grid w-11 shrink-0 place-items-center rounded-[10px] py-1 text-center", dated ? "bg-info-container text-secondary" : "bg-error-container text-on-error-container")}>
        <span className="text-[10px] font-extrabold">{dated ? WD[d!.getDay()] : "NO"}</span>
        <span className={cn("leading-tight font-bold", dated ? "text-lg" : "text-[10px]")}>{dated ? d!.getDate() : "DATE"}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-on-surface-variant">{[`Session ${n}`, slotLabel(s.slot, bells), s.status === "taught" ? "Taught" : ""].filter(Boolean).join(" · ")}</span>
        <span className={cn("block truncate text-sm", s.focus ? "font-semibold text-on-surface" : "font-medium text-secondary")}>{s.focus || "Tap to plan this session"}</span>
        {(s.activities.length > 0 || s.homework) && <span className="block truncate text-xs text-on-surface-variant">{[s.activities.length ? `${s.activities.length} steps · ${mins} min` : "", s.homework ? "Homework" : ""].filter(Boolean).join(" · ")}</span>}
      </span>
    </button>
    {onRemove ? <button type="button" aria-label={`Remove session ${n}`} onClick={onRemove} className="cursor-pointer rounded p-1.5 text-on-surface-variant hover:bg-surface-container"><X size={16} /></button>
      : <Lock size={15} className="mx-2 text-outline" aria-label="Taught sessions stay" />}
  </li>;
}

function FileRow({ name, sub, image, isNew, disabled, onRemove }: { name: string; sub: string; image: boolean; isNew?: boolean; disabled?: boolean; onRemove: () => void }) {
  return <li className="flex items-center gap-2.5 rounded-md border border-outline-variant/80 bg-surface-container-lowest py-1.5 pr-1 pl-1.5">
    <IconTile icon={image ? ImageIcon : FileText} tone={image ? "purple" : "danger"} size={32} />
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{name}</span>{sub && <span className="block text-xs text-on-surface-variant">{sub}</span>}</span>
    {isNew && <Badge tone="brand">New</Badge>}
    <button type="button" aria-label={`Remove ${name}`} disabled={disabled} onClick={onRemove} className="cursor-pointer rounded p-1.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-50"><X size={16} /></button>
  </li>;
}

/** plans one session: what (focus), when (date + period), the steps with minutes, and homework */
function SessionEditor({ session, bells, today, onSave }: { session: Session; bells: BellSlot[]; today: string; onSave: (s: Session) => void }) {
  const periods = bells.filter((b) => !b.isBreak).map((b) => b.id);
  const [focus, setFocus] = useState(session.focus);
  const [homework, setHomework] = useState(session.homework);
  const [date, setDate] = useState(session.date);
  const [slot, setSlot] = useState(periods.includes(session.slot) ? session.slot : periods[0] ?? "");
  const [steps, setSteps] = useState(session.activities);
  const [step, setStep] = useState("");
  const [stepMins, setStepMins] = useState(10);
  const total = steps.reduce((a, e) => a + e.mins, 0);
  function addStep() {
    const t = step.trim();
    if (!t) return;
    setSteps((s) => [...s, { title: t, mins: stepMins }]);
    setStep("");
  }
  return <div className="space-y-4">
    <Field label="Focus"><Input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="What will you teach? e.g. Personal pronouns" className="font-semibold" /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Date" hint={date ? sessionDay(date, today) : undefined}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Period">
        <Select value={slot} onChange={(e) => setSlot(e.target.value)} disabled={!periods.length}>
          {!periods.length && <option value="">Pick</option>}
          {periods.map((p) => <option key={p} value={p}>{slotLabel(p, bells)}</option>)}
        </Select>
      </Field>
    </div>
    <div>
      <div className="mb-2 flex items-center justify-between"><span className="t-label-caps text-on-surface-variant">Steps</span>{total > 0 && <span className="text-xs text-on-surface-variant">{total} min</span>}</div>
      {steps.length > 0 && <ul className="mb-2 divide-y divide-outline-variant/60 rounded-lg border border-outline-variant/60">{steps.map((a, i) => <li key={i} className="flex items-center gap-2.5 py-1 pr-1 pl-3">
        <span className="w-14 shrink-0 text-xs font-bold text-secondary">{a.mins} min</span>
        <span className="min-w-0 flex-1 truncate text-sm">{a.title}</span>
        <button type="button" aria-label={`Remove step ${a.title}`} onClick={() => setSteps((s) => s.filter((_, j) => j !== i))} className="cursor-pointer rounded p-1.5 text-on-surface-variant hover:bg-surface-container"><X size={15} /></button>
      </li>)}</ul>}
      <div className="flex items-center gap-2">
        <Select aria-label="Minutes" value={stepMins} onChange={(e) => setStepMins(Number(e.target.value))} className="w-24 shrink-0">
          {MINUTES.map((m) => <option key={m} value={m}>{m} min</option>)}
        </Select>
        <div className="min-w-0 flex-1"><InlineAdd value={step} onChange={setStep} onAdd={addStep} placeholder="Step, e.g. Warm-up quiz" label="Add step" /></div>
      </div>
    </div>
    <Field label="Homework"><Input value={homework} onChange={(e) => setHomework(e.target.value)} placeholder="Optional, e.g. Workbook p. 12" /></Field>
    <Button className="w-full" onClick={() => onSave({
      ...session, focus: focus.trim(), date, slot, homework: homework.trim(),
      activities: [...steps, ...(step.trim() ? [{ title: step.trim(), mins: stepMins }] : [])],
    })}><Check size={16} />Save session</Button>
  </div>;
}
