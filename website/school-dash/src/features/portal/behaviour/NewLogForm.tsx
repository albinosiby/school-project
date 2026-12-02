"use client";
// /me/behaviour/new (new_log_screen.dart + custom_badge_sheet.dart): pick the student (class + roster, recent students as
// quick picks), the kind (praise / guidance flag / pastoral note), a badge from the catalogue or a new custom badge,
// the context and observation note, the merits for praise, the record options and an optional evidence file.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  Award, Check, CloudUpload, Crown, Flag, FolderOpen, GraduationCap, Heart, Lightbulb, MessageCircle, Paperclip, PenLine, Plus, Rocket, Send, ShieldCheck,
  SlidersHorizontal, Sparkles, Star, Trophy, UserRound, Users, X, type LucideIcon,
} from "lucide-react";
import { Avatar, Badge, Button, Field, Input, LoadingSkeleton, Modal, Select, Switch, Textarea, useToast } from "@/components/ui";
import { IconTile, Panel, PortalHeader } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { studentClassId } from "@/features/ops/shared";
import { classIdLabel } from "../teaching";
import { useBehaviour } from "./useBehaviour";
import { uploadEvidence } from "./upload";
import { EmptyBlock, Eyebrow, chip, outlineLink } from "./bits";
import {
  BADGE_ICONS, BADGE_MERITS, BADGE_NAME_MAX, BADGE_THEMES, EVIDENCE_ACCEPT, KINDS, MERIT_QUICK, NOTE_MAX, PRAISE_CATEGORIES, badgeDoc, badgesOfKind,
  emptyBadge, emptyDraft, evidenceError, logDoc, meritsOf, newId, rollTag, validateBadge, validateLog, withBadge, type Badge as BadgeT, type BadgeDraft, type Kind, type LogDraft,
} from "./logic";

const ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  trophy: Trophy, sparkle: Sparkles, idea: Lightbulb, empathy: Heart, rocket: Rocket, crown: Crown, scholar: GraduationCap, teamwork: Users,
};
export const BadgeIcon = ({ icon, size = 14 }: { icon?: string; size?: number }) => { const I = ICONS[icon ?? ""] ?? Award; return <I size={size} />; };
const THEME: Record<string, string> = {
  "Classic Academic Blue": "bg-info-container text-secondary", "Emerald Growth": "bg-success-container text-success",
  "Sunrise Amber": "bg-warning-container text-warning", "Royal Violet": "bg-tertiary-fixed text-on-tertiary-fixed-variant",
};
const KIND_ICON = { praise: Award, flag: Flag, note: MessageCircle } as const;

export function NewLogForm({ classId, studentId }: { classId?: string; studentId?: string }) {
  const b = useBehaviour();
  if (!b.data.teaching) return <EmptyBlock icon={ShieldCheck} title="Only teachers keep behaviour logs" hint="Your account is not a teaching account. Ask the school office if this is wrong." />;
  if (!b.ready) return <LoadingSkeleton variant="form" label="Loading…" />;
  if (!b.data.classIds.length) return <EmptyBlock icon={Users} title="No classes yet" hint="You need a class to log behaviour for." />;
  const known = studentId ? b.studentOf(studentId) : undefined;
  const knownClass = known ? studentClassId(known) : "";
  const initialClass = knownClass && b.data.classIds.includes(knownClass) ? knownClass : classId && b.data.classIds.includes(classId) ? classId : b.homeClass;
  const initialStudent = known && knownClass === initialClass ? known.id : b.rosterOf(initialClass)[0]?.id ?? "";
  return <Form b={b} initialClass={initialClass} initialStudent={initialStudent} />;
}

type Model = ReturnType<typeof useBehaviour>;

function Form({ b, initialClass, initialStudent }: { b: Model; initialClass: string; initialStudent: string }) {
  const toast = useToast();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [classId, setClassId] = useState(initialClass);
  const [d, setD] = useState<LogDraft>(() => emptyDraft(initialStudent));
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [badgeOpen, setBadgeOpen] = useState(false);

  const roster = b.rosterOf(classId);
  const student = roster.find((s) => s.id === d.studentId);
  const badges = badgesOfKind(b.badges, d.kind);
  const recent = [...new Set(b.rows.filter((l) => l.classId === classId).map((l) => l.studentId))].map((id) => roster.find((s) => s.id === id)).filter((s) => !!s).slice(0, 4);
  const set = (patch: Partial<LogDraft>) => { setD((x) => ({ ...x, ...patch })); setErr(""); };
  const back = `/me/behaviour?classId=${encodeURIComponent(classId)}`;

  function pickFile(list: FileList | null) {
    const f = list?.[0];
    if (fileInput.current) fileInput.current.value = "";
    if (!f) return;
    const e = evidenceError(f);
    if (e) { toast(e, "error"); return; }
    setFile(f);
  }

  async function publish() {
    const e = validateLog(d);
    if (e) { setErr(e); return; }
    setBusy(true);
    try {
      const id = newId("bh");
      const evidence = file ? await uploadEvidence(file, { staffId: b.data.staffId, logId: id }) : null;
      await b.logs.create({ id, ...logDoc(d, { staffId: b.data.staffId, teacher: b.data.name, classId: (student && studentClassId(student)) || classId, evidence }) });
      toast(`Log published for ${student?.name ?? "the student"}${d.notify ? " and sent to the parent app" : ""}`);
      router.push(`/me/behaviour?classId=${encodeURIComponent(classId)}&studentId=${encodeURIComponent(d.studentId)}`);
    } catch {
      toast("Could not publish the log. Try again.", "error");
      setBusy(false);
    }
  }

  async function createBadge(draft: BadgeDraft) {
    await b.badgeStore.create({ id: newId("bdg"), ...badgeDoc(draft, b.data.staffId) });
    setD((x) => withBadge({ ...x, kind: "praise" }, { id: "", name: draft.name.trim(), kind: "praise", merits: draft.merits }));
    setErr("");
    setBadgeOpen(false);
    toast("Badge created");
  }

  return <div className="mx-auto max-w-3xl space-y-5 pb-24">
    <PortalHeader title="New log" icon={PenLine} eyebrow="Behaviour" back={{ href: back, label: "Behaviour log" }}
      subtitle="Record praise, a guidance flag or a pastoral note" className="!mb-1" />

    <Panel title="Choose student" icon={UserRound} subtitle={`Class ${classIdLabel(classId)} · ${roster.length} students`}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Class">
            <Select value={classId} onChange={(e) => { setClassId(e.target.value); set({ studentId: b.rosterOf(e.target.value)[0]?.id ?? "" }); }}>
              {b.data.classIds.map((id) => <option key={id} value={id}>Class {classIdLabel(id)}</option>)}
            </Select>
          </Field>
          <Field label="Student">
            <Select value={d.studentId} onChange={(e) => set({ studentId: e.target.value })} disabled={!roster.length}>
              {!roster.length && <option value="">No students</option>}
              {roster.map((s) => <option key={s.id} value={s.id}>{s.name} · {rollTag(s.roll)}</option>)}
            </Select>
          </Field>
        </div>
        {student && <div className="flex items-center gap-3 rounded-lg bg-info-container/60 p-3 ring-1 ring-secondary/10">
          <Avatar name={student.name} size={44} />
          <div className="min-w-0 flex-1"><p className="truncate font-semibold">{student.name}</p><p className="text-xs text-on-surface-variant">Roll {rollTag(student.roll)} · Class {classIdLabel(classId)}</p></div>
          <Badge tone="success">+{meritsOf(b.rows, student.id)} merits</Badge>
        </div>}
        {recent.length > 0 && <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Recent students">
          <span className="text-xs font-medium text-on-surface-variant">Recent:</span>
          {recent.map((s) => <button key={s.id} type="button" aria-pressed={s.id === d.studentId} onClick={() => set({ studentId: s.id })}
            className={cn(chip(s.id === d.studentId), "!px-3 !py-1 !text-xs")}>{s.name}</button>)}
        </div>}
      </div>
    </Panel>

    <Panel title="Record details" icon={Award} tone="success" subtitle="Type, badge and what you observed">
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Entry type">
          {KINDS.map((k) => { const I = KIND_ICON[k.id]; const on = d.kind === k.id; return <button key={k.id} type="button" role="radio" aria-checked={on}
            onClick={() => set({ kind: k.id as Kind, badge: "" })}
            className={cn("flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-2 py-3.5 text-center text-xs font-semibold transition sm:text-sm",
              on ? "border-secondary bg-info-container text-secondary ring-2 ring-secondary/20" : "border-outline-variant text-on-surface-variant hover:border-secondary/40 hover:bg-surface-container-low")}>
            <span className={cn("grid size-9 place-items-center rounded-[30%]", on ? "bg-secondary text-on-secondary" : "bg-surface-container")}><I size={18} /></span>{k.label}</button>; })}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2"><Eyebrow>Badge</Eyebrow><Badge tone={d.badge ? "brand" : "neutral"}>{d.badge ? "1 selected" : "None selected"}</Badge></div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Badges">
            {badges.map((x: BadgeT) => { const on = d.badge === x.name; return <button key={x.id || x.name} type="button" aria-pressed={on} onClick={() => { setD((cur) => withBadge(cur, x)); setErr(""); }}
              className={cn(chip(on), "font-medium")}>
              {on ? <Check size={14} /> : <BadgeIcon icon={x.icon} />}{x.name}{x.custom && !on && <span className="text-[10px] opacity-70">custom</span>}
            </button>; })}
            {!badges.length && <p className="text-sm text-on-surface-variant">No badges of this type yet.</p>}
          </div>
          <Button variant="outline" size="sm" className="!rounded-full" onClick={() => setBadgeOpen(true)}><Plus size={14} />Custom badge</Button>
        </div>

        <Field label="Activity / subject context" hint="Optional. Saved as “General” when left empty.">
          <Input value={d.context} maxLength={120} onChange={(e) => set({ context: e.target.value })} placeholder="e.g. Quadratic equations peer review" />
        </Field>
        <div>
          <Field label="Observation note" required>
            <Textarea value={d.note} rows={5} onChange={(e) => set({ note: e.target.value })} placeholder="Describe what you observed…" />
          </Field>
          <p className={cn("mt-1 text-right text-xs", d.note.length > NOTE_MAX ? "text-error" : "text-on-surface-variant")}>{d.note.length} / {NOTE_MAX}</p>
        </div>

        {d.kind === "praise" && <div className="space-y-2 rounded-lg bg-success-container/50 p-3.5">
          <Eyebrow className="!text-success">Merits awarded</Eyebrow>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Merits">
            {MERIT_QUICK.map((m) => { const on = !d.custom && d.merits === m; return <button key={m} type="button" aria-pressed={on} onClick={() => set({ merits: m, custom: false })}
              className={chip(on)}>+{m}</button>; })}
            <button type="button" aria-pressed={d.custom} onClick={() => set({ custom: true })} className={chip(d.custom)}>Custom</button>
          </div>
          {d.custom && <Field label="Custom merits" className="max-w-40"><Input inputMode="numeric" value={d.customMerits} onChange={(e) => set({ customMerits: e.target.value })} /></Field>}
        </div>}
      </div>
    </Panel>

    <Panel title="Record options" icon={SlidersHorizontal} tone="purple" bodyClassName="!px-2 !pb-2">
      <div className="divide-y divide-outline-variant/60">
        <Toggle icon={Send} title="Notify parent" hint={`Shows this record in the parent app and sends ${student?.guardian || "the guardian"} a notification. Off keeps it to you.`} value={d.notify} onChange={(v) => set({ notify: v })} />
        <Toggle icon={FolderOpen} title="Add to the student’s dossier" hint={student ? `Keeps this record for ${student.name.split(" ")[0]}’s progress card.` : "Keeps this record for the progress card."} value={d.dossier} onChange={(v) => set({ dossier: v })} />
        <Toggle icon={Star} title="Nominate for monthly star" hint="Flags the record as a nomination for the honour roll." value={d.nominated} onChange={(v) => set({ nominated: v })} />
      </div>
    </Panel>

    <Panel title="Attachment & evidence (optional)" icon={Paperclip} tone="neutral">
      <input ref={fileInput} type="file" accept={EVIDENCE_ACCEPT} className="hidden" aria-label="Evidence file" onChange={(e) => pickFile(e.target.files)} />
      {file ? <div className="flex items-center gap-3 rounded-lg border border-outline-variant p-3">
        <IconTile icon={Paperclip} size={36} />
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{file.name}</p><p className="text-xs text-on-surface-variant">{(file.size / 1024 / 1024).toFixed(1)} MB</p></div>
        <Button size="sm" variant="ghost" className="!rounded-full" aria-label="Remove attachment" onClick={() => setFile(null)}><X size={16} /></Button>
      </div> : <button type="button" onClick={() => fileInput.current?.click()} className="flex w-full cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-outline-variant bg-surface-container-low p-4 text-left transition hover:border-secondary/50 hover:bg-info-container/40">
        <IconTile icon={CloudUpload} size={40} />
        <span><span className="block text-sm font-semibold">Attach a classwork photo or certificate</span><span className="block text-xs text-on-surface-variant">PNG, JPG or PDF up to 10 MB</span></span>
      </button>}
    </Panel>

    <div className="sticky bottom-0 z-10 -mx-4 border-t border-outline-variant/80 bg-surface-container-lowest/95 px-4 py-3 shadow-[0_-8px_24px_-16px_rgb(15_23_42/0.25)] backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
      {err && <p role="alert" className="mb-2 text-sm font-medium text-error">{err}</p>}
      <div className="flex gap-2">
        <Link href={back} className={outlineLink}>Cancel</Link>
        <Button className="flex-1 !rounded-full" disabled={busy} onClick={() => void publish()}><Send size={16} />{busy ? "Publishing…" : "Publish"}</Button>
      </div>
    </div>

    <CustomBadgeDialog open={badgeOpen} classLabel={classIdLabel(classId)} existing={b.badges} onClose={() => setBadgeOpen(false)} onCreate={createBadge} />
  </div>;
}

function Toggle({ icon, title, hint, value, onChange }: { icon: LucideIcon; title: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return <div className="flex items-start gap-3 px-3 py-3.5">
    <IconTile icon={icon} tone={value ? "brand" : "neutral"} size={34} />
    <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><p className="text-xs text-on-surface-variant">{hint}</p></div>
    <Switch checked={value} onChange={onChange} label={title} />
  </div>;
}

function CustomBadgeDialog({ open, classLabel, existing, onClose, onCreate }: { open: boolean; classLabel: string; existing: BadgeT[]; onClose: () => void; onCreate: (b: BadgeDraft) => Promise<void> }) {
  const toast = useToast();
  const [f, setF] = useState<BadgeDraft>(emptyBadge);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setF(emptyBadge()); setErr(""); onClose(); };
  async function create() {
    const e = validateBadge(f, existing);
    if (e) { setErr(e); return; }
    setBusy(true);
    try { await onCreate(f); setF(emptyBadge()); setErr(""); }
    catch { toast("Could not create the badge. Try again.", "error"); }
    finally { setBusy(false); }
  }
  return <Modal open={open} onClose={close} title="Create custom badge" subtitle="A praise badge you can reuse in every class"
    footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button disabled={busy} onClick={() => void create()}>Create &amp; apply</Button></>}>
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-lg bg-surface-container-low p-3" aria-label="Badge preview" role="group">
        <span className={cn("grid size-12 shrink-0 place-items-center rounded-full", THEME[f.theme] ?? THEME["Classic Academic Blue"])}><BadgeIcon icon={f.icon} size={22} /></span>
        <div className="min-w-0"><p className="truncate font-semibold">{f.name.trim() || "Badge name"}</p><p className="text-xs text-on-surface-variant">{f.category} · Class {classLabel} · +{f.merits} merits</p></div>
      </div>
      <Field label="Badge name" required error={err || undefined} hint={`${f.name.length} / ${BADGE_NAME_MAX}`}>
        <Input value={f.name} maxLength={BADGE_NAME_MAX} placeholder="e.g. Inquisitive Thinker" onChange={(e) => { setF({ ...f, name: e.target.value }); setErr(""); }} />
      </Field>
      <Field label="Praise category">
        <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{PRAISE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
      </Field>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-on-surface-variant">Icon</p>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Icon">
          {BADGE_ICONS.map((i) => <button key={i} type="button" role="radio" aria-checked={f.icon === i} aria-label={i} onClick={() => setF({ ...f, icon: i })}
            className={cn("grid h-12 cursor-pointer place-items-center rounded-lg border", f.icon === i ? "border-secondary bg-secondary-container/20 text-secondary" : "border-outline-variant text-on-surface-variant hover:bg-surface-container-low")}><BadgeIcon icon={i} size={18} /></button>)}
        </div>
      </div>
      <Field label="Theme colour">
        <Select value={f.theme} onChange={(e) => setF({ ...f, theme: e.target.value })}>{BADGE_THEMES.map((t) => <option key={t}>{t}</option>)}</Select>
      </Field>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-on-surface-variant">Default merits</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Default merits">
          {BADGE_MERITS.map((m) => <button key={m} type="button" aria-pressed={f.merits === m} onClick={() => setF({ ...f, merits: m })}
            className={cn("cursor-pointer rounded-full border px-3 py-1 text-sm font-semibold", f.merits === m ? "border-secondary bg-secondary text-on-secondary" : "border-outline-variant hover:bg-surface-container-low")}>+{m}</button>)}
        </div>
      </div>
    </div>
  </Modal>;
}
