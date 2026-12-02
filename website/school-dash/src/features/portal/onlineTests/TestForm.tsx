"use client";
// /me/tests/new and /me/tests/{id}/edit (test_edit_screen.dart): the test details, the question builder (sections A/B/C,
// multiple choice, short answer, true / false, marks and the correct key), the schedule and the security switches.
// Saved the way the app's OnlineTestsBloc saves it: a draft, or published (upcoming), with a `ts_notices` entry when
// parents are notified.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BellRing, CircleDot, Clock, Copy, FilePlus2, PenLine, Plus, ShieldCheck, Timer, ToggleRight, Trash2, Trophy, Type, BadgeCheck, type LucideIcon } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, LoadingSkeleton, Modal, Select, Switch, Textarea, useToast } from "@/components/ui";
import { IconTile, PortalHeader, Surface } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { classRoster } from "../teaching";
import { useOnlineTests } from "./useOnlineTests";
import { NOT_TEACHING } from "./TestsView";
import {
  QUESTION_TYPES, SECTIONS, SECTION_NAMES, TEST_TYPES, addMins, classIdOfLabel, cutoffPercent, dateLabel, duplicateAt, emptyTestForm, fmtTime, formOfTest,
  labelOf, newQuestionId, questionDraft, questionError, questionFrom, savedTest, sectionMarks, totalMarks, validateTest,
  type OnlineTest, type Question, type QuestionDraft, type TestErrors, type TestForm as Form,
} from "./logic";

export function TestForm({ editId }: { editId?: string }) {
  const hook = useOnlineTests();
  const { data, tests, ready } = hook;
  if (!data.teaching) return NOT_TEACHING;
  if (!ready) return <LoadingSkeleton variant="form" label="Loading…" />;
  const editing = editId ? tests.find((t) => t.id === editId) : undefined;
  const back = <Link href="/me/tests" className="text-sm font-semibold text-secondary">Back to online tests</Link>;
  if (editId && !editing) return <Surface><EmptyState title="Test not found" hint="It may have been deleted." action={back} /></Surface>;
  if (editing && editing.status !== "draft" && editing.status !== "upcoming") return <Surface><EmptyState title="This test can no longer be edited" hint="Only drafts and upcoming tests can be changed. Reuse a completed test to start a new copy." action={back} /></Surface>;
  if (!editing && !data.classIds.length) return <Surface><EmptyState title="No classes assigned" hint="You have no classes to set tests for." /></Surface>;
  return <FormBody key={editing?.id ?? "new"} editing={editing} hook={hook} />;
}

type Hook = ReturnType<typeof useOnlineTests>;

function FormBody({ editing, hook }: { editing?: OnlineTest; hook: Hook }) {
  const { data, tests, createTest, updateTest, notify } = hook;
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => {
    if (editing) return formOfTest(editing, new Date());
    const cls = labelOf(data.classIds[0]!);
    return emptyTestForm(new Date(), cls, data.subjectsFor(data.classIds[0]!)[0] ?? "");
  });
  const [errors, setErrors] = useState<TestErrors>({});
  const [section, setSection] = useState<string>("A");
  const [sheet, setSheet] = useState<{ index: number; draft: QuestionDraft; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const labels = data.classIds.map(labelOf);
  const classOpts = labels.includes(form.cls) || !form.cls ? labels : [...labels, form.cls];
  const classId = classIdOfLabel(form.cls, data.classIds);
  const subjects = classId ? data.subjectsFor(classId) : [];
  const subjectOpts = subjects.includes(form.subject) || !form.subject ? subjects : [...subjects, form.subject];
  const total = totalMarks(form.questions);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const setClass = (cls: string) => {
    const id = classIdOfLabel(cls, data.classIds);
    setForm((f) => ({ ...f, cls, subject: (id ? data.subjectsFor(id) : [])[0] ?? "" }));
    setErrors((e) => ({ ...e, cls: undefined, subject: undefined }));
  };
  const setQuestions = (qs: Question[]) => { setForm((f) => ({ ...f, questions: qs })); setErrors((e) => ({ ...e, questions: undefined, cutoff: undefined })); };

  async function save(publish: boolean) {
    const e = validateTest(form, { classes: labels, subjects, publish });
    setErrors(e);
    const fieldErr = Object.entries(e).some(([k, v]) => v && !["cls", "subject", "questions"].includes(k));
    const message = e.cls ?? e.subject ?? (fieldErr ? "Please fix the highlighted fields" : e.questions);
    if (message) { toast(message, "error"); return; }
    setBusy(true);
    try {
      const students = classId ? classRoster(data.students, classId).length : 40;
      const out = savedTest(form, { publish, existing: editing, count: tests.length, students, ...(classId ? { classId } : {}) });
      let id = editing?.id;
      if (editing) await updateTest(editing.id, out.doc);
      else id = await createTest(out.doc);
      if (out.notice) await notify(out.notice);
      toast(out.message);
      router.push(id ? `/me/tests/${id}` : "/me/tests");
    } catch {
      toast("Could not save the test. Check your connection.", "error");
      setBusy(false);
    }
  }

  const openSheet = (type: string, index = -1) => setSheet({ index, draft: questionDraft(type, section, index >= 0 ? form.questions[index] : undefined) });
  function saveQuestion() {
    if (!sheet) return;
    const err = questionError(sheet.draft);
    if (err) { setSheet({ ...sheet, error: err }); return; }
    const old = sheet.index >= 0 ? form.questions[sheet.index] : undefined;
    const q = questionFrom(sheet.draft, old?.id ?? newQuestionId());
    setQuestions(old ? form.questions.map((x, i) => (i === sheet.index ? q : x)) : [...form.questions, q]);
    setSection(q.section);
    setSheet(null);
  }

  const isDraft = !editing || editing.status === "draft";
  const end = addMins(form.time, Number.parseInt(form.duration, 10) || 0);
  return <div className="mx-auto max-w-3xl space-y-5 pb-4">
    <PortalHeader className="!mb-1" back={{ href: editing ? `/me/tests/${editing.id}` : "/me/tests", label: editing ? "Back to the test" : "Online tests" }}
      icon={editing ? PenLine : FilePlus2} title={editing ? "Edit test" : "Create test"}
      subtitle={editing ? editing.code : [form.cls && `Class ${form.cls}`, form.subject].filter(Boolean).join(" • ")} />

    <Section n={1} title="Details" icon={Type}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assessment title" required error={errors.title} className="sm:col-span-2"><Input value={form.title} maxLength={200} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Unit Test 4: Trigonometric Ratios" className="text-base font-semibold" /></Field>
        <Field label="Assessment type"><Select value={form.type} onChange={(e) => set("type", e.target.value)}>{TEST_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
        <Field label="Class" error={errors.cls}><Select value={form.cls} onChange={(e) => setClass(e.target.value)}>{classOpts.map((c) => <option key={c} value={c}>Class {c}</option>)}</Select></Field>
        <Field label="Subject" error={errors.subject} className="sm:col-span-2">
          {subjectOpts.length ? <Select value={form.subject} onChange={(e) => set("subject", e.target.value)}>{!form.subject && <option value="">Pick a subject</option>}{subjectOpts.map((s) => <option key={s}>{s}</option>)}</Select>
            : <p className="rounded border border-dashed border-outline-variant px-3 py-2 text-sm text-on-surface-variant">No subject assigned to you in this class</p>}
        </Field>
        <Field label="Duration (mins)" error={errors.duration}><Input inputMode="numeric" maxLength={3} value={form.duration} onChange={(e) => set("duration", e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Pass cutoff (marks)" error={errors.cutoff}><Input inputMode="numeric" maxLength={4} value={form.cutoff} onChange={(e) => set("cutoff", e.target.value.replace(/\D/g, ""))} /></Field>
      </div>
      <dl aria-label="Paper summary" className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
        <StatBox icon={Trophy} label="Total marks" value={String(total)} sub={`${form.questions.length} ${form.questions.length === 1 ? "question" : "questions"}`} />
        <StatBox icon={Clock} label="Duration" value={`${form.duration || 0}m`} sub="Timed session" />
        <StatBox icon={BadgeCheck} label="Cutoff" value={form.cutoff || "0"} sub={`${total === 0 ? 0 : cutoffPercent(form)}% min pass`} good />
      </dl>
    </Section>

    <Section n={2} title="Questions" icon={CircleDot} trailing={`${total} marks`}>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface-container" aria-hidden>
        {SECTIONS.map((s, i) => (total === 0 || sectionMarks(form.questions, s) > 0) &&
          <div key={s} className={cn("h-full", ["bg-secondary", "bg-secondary/70", "bg-secondary/35"][i])} style={{ flexGrow: total === 0 ? 1 : sectionMarks(form.questions, s) }} />)}
      </div>
      <div role="group" aria-label="Sections" className="mt-3 grid grid-cols-3 gap-2">
        {SECTIONS.map((s) => {
          const m = sectionMarks(form.questions, s);
          return <button key={s} type="button" aria-pressed={section === s} onClick={() => setSection(s)}
            className={cn("min-w-0 cursor-pointer rounded-md border px-3 py-2.5 text-left transition-colors", section === s ? "border-secondary bg-info-container text-secondary ring-2 ring-secondary/15" : "border-outline-variant bg-surface-container-lowest hover:border-secondary/40")}>
            <span className="block truncate text-sm font-semibold">Sec {s}: {SECTION_NAMES[s]}</span>
            <span className="block truncate text-[11px] text-on-surface-variant">{m} marks ({total === 0 ? 0 : Math.round((m * 100) / total)}%)</span>
          </button>;
        })}
      </div>
      <p className="mt-5 mb-2 text-[11px] font-bold tracking-[0.08em] text-on-surface-variant uppercase">Add to section {section}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {QUESTION_TYPES.map(([type, label]) => <button key={type} type="button" onClick={() => openSheet(type)}
          className="flex h-12 cursor-pointer items-center gap-2.5 rounded-md border border-dashed border-outline-variant bg-surface-container-low px-3 text-sm font-semibold transition-colors hover:border-secondary hover:bg-info-container hover:text-secondary">
          {type === "MCQ" ? <CircleDot size={16} className="text-secondary" /> : type === "Short Answer" ? <Type size={16} className="text-secondary" /> : <ToggleRight size={16} className="text-secondary" />}
          <Plus size={14} className="text-outline" />{label}
        </button>)}
      </div>
      {errors.questions && <p className="mt-2 text-xs text-error">{errors.questions}</p>}
      <div className="mt-4 space-y-4">
        {!form.questions.length && <p className="rounded-md border border-dashed border-outline-variant bg-surface-container-low px-3 py-8 text-center text-sm text-on-surface-variant">No questions yet. Add a question to build the paper.</p>}
        {SECTIONS.map((s) => {
          const idx = form.questions.map((q, i) => [q, i] as const).filter(([q]) => q.section === s);
          if (!idx.length) return null;
          return <section key={s} aria-label={`Section ${s}`} className="space-y-2">
            <h3 className="text-[11px] font-bold tracking-[0.08em] text-on-surface-variant uppercase">Section {s}: {SECTION_NAMES[s]} <span className="opacity-70">• {idx.length} • {sectionMarks(form.questions, s)} marks</span></h3>
            {idx.map(([q, i]) => <QuestionCard key={q.id} n={i + 1} q={q}
              onEdit={() => openSheet(q.type, i)} onDuplicate={() => setQuestions(duplicateAt(form.questions, i, newQuestionId()))}
              onDelete={() => setQuestions(form.questions.filter((_, j) => j !== i))} />)}
          </section>;
        })}
      </div>
    </Section>

    <Section n={3} title="Schedule & security" icon={ShieldCheck}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Examination date" error={errors.date} hint={dateLabel(form.date, true)}><Input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Start time" error={errors.time}><Input type="time" value={form.time} onChange={(e) => set("time", e.target.value)} /></Field>
        <div><span className="mb-1.5 block text-xs font-semibold text-on-surface-variant">End window</span>
          <p aria-label="End window" className="flex h-10 items-center gap-2 rounded-md border border-outline-variant bg-surface-container-low px-3 text-sm font-semibold"><Timer size={15} className="text-secondary" />{fmtTime(end)}</p></div>
      </div>
      <div className="mt-5 divide-y divide-outline-variant/70 rounded-md border border-outline-variant/70">
        <SwitchRow icon={ShieldCheck} title="Webcam & tab lock proctoring" subtitle="Restricts browser focus and logs tab departures" checked={form.proctor} onChange={(v) => set("proctor", v)} />
        <SwitchRow icon={Clock} title="5-minute grace period" subtitle="Accommodates brief internet or bus delays" checked={form.grace} onChange={(v) => set("grace", v)} />
        <SwitchRow icon={BellRing} title="Notify parents & students" subtitle={`Send exam alerts to Class ${form.cls} parents and the student app when the test is published`} checked={form.notify} onChange={(v) => set("notify", v)} />
      </div>
    </Section>

    <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-outline-variant/80 bg-surface-container-lowest/95 p-3 shadow-pop backdrop-blur">
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm font-semibold">{form.questions.length} questions • {total} marks</p>
        <p className="truncate text-xs text-on-surface-variant">{dateLabel(form.date)} • {fmtTime(form.time)}–{fmtTime(end)}</p>
      </div>
      {isDraft ? <Button variant="outline" onClick={() => save(false)} disabled={busy}>Save draft</Button>
        : <Link href={`/me/tests/${editing!.id}`} className="inline-flex h-10 items-center rounded-lg border border-outline-variant px-4 text-sm font-semibold hover:bg-surface-container-low">Cancel</Link>}
      <Button onClick={() => save(true)} disabled={busy}>{busy ? "Saving…" : isDraft ? "Publish" : "Save changes"}</Button>
    </div>

    {sheet && <QuestionSheet sheet={sheet} onChange={(draft) => setSheet({ ...sheet, draft, error: undefined })} onClose={() => setSheet(null)} onSave={saveQuestion} />}
  </div>;
}

function QuestionSheet({ sheet, onChange, onClose, onSave }: { sheet: { index: number; draft: QuestionDraft; error?: string }; onChange: (d: QuestionDraft) => void; onClose: () => void; onSave: () => void }) {
  const d = sheet.draft;
  const label = QUESTION_TYPES.find(([t]) => t === d.type)?.[1] ?? d.type;
  const upd = (p: Partial<QuestionDraft>) => onChange({ ...d, ...p });
  return <Modal open onClose={onClose} title={sheet.index >= 0 ? "Edit question" : `Add ${label.toLowerCase()} question`}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={onSave}>{sheet.index >= 0 ? "Save question" : "Add question"}</Button></>}>
    <div className="space-y-4">
      <Field label="Question prompt"><Textarea rows={3} value={d.prompt} onChange={(e) => upd({ prompt: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Marks"><Input inputMode="numeric" maxLength={3} value={d.marks} onChange={(e) => upd({ marks: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Section"><Select value={d.section} onChange={(e) => upd({ section: e.target.value })}>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}: {SECTION_NAMES[s]}</option>)}</Select></Field>
      </div>
      {d.type === "MCQ" && <fieldset className="space-y-2">
        <legend className="mb-1.5 text-xs font-semibold text-on-surface-variant">Options & correct key</legend>
        {d.options.map((o, i) => {
          const letter = String.fromCharCode(65 + i);
          return <div key={letter} className="flex items-center gap-2">
            <input type="radio" name="correct" aria-label={`Option ${letter} is correct`} checked={d.correct === i} onChange={() => upd({ correct: i })} className="size-4 accent-[var(--color-success)]" />
            <Input aria-label={`Option ${letter}`} placeholder={`Option ${letter}`} value={o} onChange={(e) => upd({ options: d.options.map((x, j) => (j === i ? e.target.value : x)) })} />
          </div>;
        })}
      </fieldset>}
      {d.type === "True / False" && <fieldset className="flex gap-2">
        <legend className="mb-1.5 text-xs font-semibold text-on-surface-variant">Correct answer</legend>
        {["True", "False"].map((v, i) => <label key={v} className={cn("flex flex-1 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold", d.correct === i ? "border-success bg-success-container" : "border-outline-variant")}>
          <input type="radio" name="tf" checked={d.correct === i} onChange={() => upd({ correct: i })} />{v}</label>)}
      </fieldset>}
      {sheet.error && <p role="alert" className="text-sm text-error">{sheet.error}</p>}
    </div>
  </Modal>;
}

function QuestionCard({ n, q, onEdit, onDuplicate, onDelete }: { n: number; q: Question; onEdit: () => void; onDuplicate: () => void; onDelete: () => void }) {
  return <article aria-label={`Question ${n}`} className="rounded-md border border-outline-variant/80 bg-surface-container-lowest p-3.5 transition-colors hover:border-secondary/30">
    <div className="flex items-center gap-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-[30%] bg-info-container text-xs font-bold text-secondary">{n}</span>
      <Badge tone="brand">{q.marks} {q.marks === 1 ? "mark" : "marks"} • {q.type}</Badge>
      <span className="flex-1" />
      <IconBtn label={`Edit question ${n}`} onClick={onEdit}><PenLine size={16} /></IconBtn>
      <IconBtn label={`Duplicate question ${n}`} onClick={onDuplicate}><Copy size={16} /></IconBtn>
      <IconBtn label={`Delete question ${n}`} onClick={onDelete} danger><Trash2 size={16} /></IconBtn>
    </div>
    <p className="mt-2 font-semibold whitespace-pre-wrap">{q.prompt}</p>
    {q.options.length > 0 && <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
      {q.options.map((o, i) => <li key={i} className={cn("flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-sm", q.correct === i ? "bg-success-container/60" : "bg-surface-container-low")}>
        <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold", q.correct === i ? "bg-success text-white" : "bg-surface-container-lowest text-on-surface-variant")}>{String.fromCharCode(65 + i)}</span>
        <span className={cn("min-w-0 flex-1", !o && "text-outline italic")}>{o || "(empty)"}</span>
        {q.correct === i && <span className="text-xs font-semibold text-success">Correct key</span>}
      </li>)}
    </ul>}
  </article>;
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className={cn("grid size-8 cursor-pointer place-items-center rounded-md hover:bg-surface-container", danger ? "text-error" : "text-on-surface-variant")}>{children}</button>;
}

/** a numbered step card (the app's stepped form) */
function Section({ n, title, icon, trailing, children }: { n: number; title: string; icon: LucideIcon; trailing?: string; children: React.ReactNode }) {
  return <Surface className="p-4 sm:p-5" role="group" aria-label={title}>
    <div className="mb-4 flex items-center gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-on-secondary shadow-[0_6px_14px_-6px_rgb(47_79_216/0.7)]">{n}</span>
      <h2 className="flex min-w-0 flex-1 items-center gap-2 text-[15px] font-bold">{title}</h2>
      {trailing ? <span className="rounded-full bg-info-container px-2.5 py-1 text-xs font-bold text-secondary">{trailing}</span> : <IconTile icon={icon} size={32} tone="neutral" />}
    </div>
    {children}
  </Surface>;
}

function StatBox({ icon: Icon, label, value, sub, good }: { icon: LucideIcon; label: string; value: string; sub: string; good?: boolean }) {
  return <div className="min-w-0 rounded-md border border-outline-variant/70 bg-surface-container-low p-3">
    <dt className="flex items-center gap-1 truncate text-[10px] font-bold tracking-wide text-on-surface-variant uppercase"><Icon size={13} className="shrink-0 text-secondary" />{label}</dt>
    <dd className="mt-0.5 text-xl font-extrabold tabular-nums">{value}</dd>
    <dd className={cn("truncate text-[11px]", good ? "font-semibold text-success" : "text-on-surface-variant")}>{sub}</dd>
  </div>;
}

function SwitchRow({ icon, title, subtitle, checked, onChange }: { icon: LucideIcon; title: string; subtitle: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <div className="flex items-center gap-3 px-3.5 py-3">
    <IconTile icon={icon} size={36} />
    <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><p className="text-xs text-on-surface-variant">{subtitle}</p></div>
    <Switch checked={checked} onChange={onChange} label={title} />
  </div>;
}
