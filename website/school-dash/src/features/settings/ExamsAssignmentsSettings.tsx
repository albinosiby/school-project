"use client";
// Settings → Exams & Assignments, grade by grade. Which exams there are, and how many in each term or semester, comes
// from the grade's academic hierarchy (Settings → Academic Year, `academicStructure.ts`). Here each grade sets, for each of
// each sitting of those exams (Internal exam 1, 2, 3…, grouped by term), on its own:
//   1. Exam: whether the grade sits it, its starting out-of marks, and the attendance it needs;
//   2. Subjects: which of the grade's subjects sit it;
//   3. Marks: for each chosen subject its out-of and pass marks, and its question paper (sections × questions × marks).
// Then the grade's graded assignments. Exams and assignments are `set_assessment_plans/{planId}`
// (features/exams/assessmentPlan.ts). The grade's subjects come from its setup (subject scheme / classes).
import { Fragment, useState } from "react";
import { Check, ChevronDown, Copy, ChevronLeft, ChevronRight, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, LoadingSkeleton, Modal, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { useSchoolSubjects } from "@/lib/schoolSubjects";
import type { AcademicClass } from "@/lib/academicStreams";
import { classGroups, schemeId, type SubjectScheme } from "@/features/exams/assessmentScheme";
import {
  cleanPlan, copyExam, newPlan, copyPaper, defaultPassMarks, examAttendanceRule, examSittings, examSubject, examSubjects, newPaperSection, paperQuestions, paperTotal,
  planError, planExamFor, planId, readPlan, subjectAssignments, subjectAttendance, examMarksText, withStartingMarks, withKinds, yearlyCount,
  type AssessmentPlan, type AttendanceBasis, type ExamSitting, type ExamSubject, type PaperSection, type PlanExam, type PlanScope, type PlanSubjectAssignments,
} from "@/features/exams/assessmentPlan";
import { examKinds, useYearStructure, type ExamKind, type PeriodLabel, type YearPeriod } from "./academicStructure";

type ClassRow = AcademicClass & { subjects?: string[]; deleted?: boolean };
const errText = (e: unknown) => (e instanceof Error && e.message ? e.message.replace(/^Firebase:\s*/, "") : "Unknown error");
const numberOr = (text: string, fallback: number | null) => (text.trim() === "" ? fallback : Number(text));
const STRUCTURE_LINK = "/settings?section=year";

export function ExamsAssignmentsSettings() {
  const plans = useCollection<AssessmentPlan>("set_assessment_plans");
  const schemes = useCollection<SubjectScheme>("set_subject_schemes");
  const classes = useCollection<ClassRow>("classes");
  const year = useYearStructure();
  const catalog = useSchoolSubjects();
  /** the hierarchy whose exams are being configured, and the grade picked in it */
  const [openId, setOpenId] = useState<string | null>(null);
  const [picked, setPicked] = useState("");
  if (!plans.ready || !schemes.ready || !classes.ready || !year.ready || !catalog.ready)
    return <LoadingSkeleton variant="form" label="Loading exams and assignments…" className="text-sm text-on-surface-variant" />;
  if (plans.error) return <div role="alert"><p>Could not load the exam plans.</p><Button variant="outline" onClick={plans.reload}>Retry</Button></div>;

  const groups = classGroups(classes.rows.filter((c) => c.deleted !== true));
  if (!groups.length) return <p className="text-sm text-on-surface-variant">Add grades under Settings → Classes &amp; Sections first. Each grade then gets its own exams and assignments here.</p>;
  const hasPlan = (key: string) => plans.rows.some((p) => p.id === planId(key));
  const groupsOf = (h: { grades: string[] }) => groups.filter((g) => h.grades.includes(g.grade));
  const loose = groups.filter((g) => !year.hierarchyOf(g.grade));
  const open = openId ? year.hierarchies.find((h) => h.id === openId) : undefined;
  const active = catalog.subjects.filter((subject) => subject.active).map((subject) => subject.name);
  // a grade's subjects: its scheme, then the subjects of its classes; a grade with none offers every school subject
  const subjectsOf = (g: (typeof groups)[number]) => [...new Set([...(schemes.rows.find((row) => row.id === schemeId(g.key))?.subjects ?? []).map((s) => s.subject),
    ...classes.rows.filter((c) => g.classIds.includes(c.id)).flatMap((c) => c.subjects ?? [])].filter(Boolean))];
  const configure = (hierarchyId: string, groupKey: string) => { setOpenId(hierarchyId); setPicked(groupKey); };

  if (!open) return <div className="space-y-4">
    <div><h3 className="font-semibold">Exams by academic hierarchy</h3>
      <p className="text-sm text-on-surface-variant">Each academic hierarchy lists its terms and exams. Configure the exams of a hierarchy to set, grade by grade, which exams it sits, their subjects, marks and qn paper marking schemes.</p></div>
    {!year.hierarchies.length && <p className="rounded-lg border border-dashed border-outline-variant p-6 text-center text-sm text-on-surface-variant">
      No academic hierarchies yet. <a href={STRUCTURE_LINK} className="font-semibold text-secondary hover:underline">Add one in Academic Year</a> first; its exams then show here.</p>}
    <div className="space-y-4">{year.hierarchies.map((h) => {
      const own = groupsOf(h);
      const done = own.filter((g) => hasPlan(g.key)).length;
      const kinds = examKinds(h.periods);
      return <article key={h.id} aria-label={`${h.name} hierarchy`} className="flex flex-col gap-3 rounded-lg border border-outline-variant/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><p className="font-semibold">{h.name}</p>
            <p className="text-sm text-on-surface-variant">{own.length ? own.map((g) => g.title).join(", ") : "No grades"}</p></div>
          <Badge tone={own.length && done === own.length ? "success" : "warning"}>{done} of {own.length} configured</Badge>
        </div>
        <ul className="space-y-1 border-l-2 border-outline-variant/60 pl-3 text-sm">{h.periods.map((p) => <li key={p.id}>
          <span className="font-medium">{p.name}</span><span className="text-on-surface-variant"> → {termExams(kinds, p.id) || "no exams"}</span></li>)}</ul>
        {kinds.length > 0 && own.length > 0 && <ul className="space-y-3" aria-label={`${h.name} grades`}>{own.map((g) => {
          const saved = plans.rows.find((p) => p.id === planId(g.key));
          const subjects = subjectsOf(g).length ? subjectsOf(g) : active;
          return <GradeSummary key={g.key} title={g.title} periods={h.periods} sittings={examSittings(kinds, h.periods)} word={h.periodLabel} subjects={subjects}
            plan={saved ? readPlan(g.key, saved) : undefined} onConfigure={() => configure(h.id, g.key)} />;
        })}</ul>}
        <Button className="mt-auto self-start" disabled={!own.length || !kinds.length} onClick={() => configure(h.id, own.find((g) => !hasPlan(g.key))?.key ?? own[0]?.key ?? "")}>
          <Pencil size={14} />Configure exams</Button>
      </article>;
    })}</div>
    {loose.length > 0 && <p role="status" className="text-sm text-warning">{loose.map((g) => g.title).join(", ")} {loose.length === 1 ? "is" : "are"} in no academic hierarchy yet. <a href={STRUCTURE_LINK} className="font-semibold text-secondary hover:underline">Add {loose.length === 1 ? "it" : "them"} in Academic Year</a>.</p>}
  </div>;

  const own = groupsOf(open);
  const group = own.find((row) => row.key === picked) ?? own[0];
  const back = <Button size="sm" variant="ghost" onClick={() => setOpenId(null)}><ChevronLeft size={14} />All hierarchies</Button>;
  if (!group) return <div className="space-y-3">{back}<p className="text-sm text-on-surface-variant">{open.name} has no grades.</p></div>;

  const savedPlan = plans.rows.find((row) => row.id === planId(group.key));
  const ownSubjects = subjectsOf(group);
  const subjects = ownSubjects.length ? ownSubjects : active;
  const periods = open.periods;
  const kinds = examKinds(periods);
  const sittings = examSittings(kinds, periods);
  // copy from grades of the same hierarchy: they hold the same exams
  const otherPlans = own.filter((g) => g.key !== group.key && hasPlan(g.key));
  const otherGrades = own.filter((g) => g.key !== group.key);
  /** gives every other grade of the hierarchy this grade's exams and assignments (each keeps its own subjects) */
  const applyToOthers = async (plan: AssessmentPlan) => {
    for (const g of otherGrades) {
      const base = newPlan(g.key);
      const target = cleanPlan({ ...plan, id: base.id, groupKey: base.groupKey, grade: base.grade, streamId: base.streamId,
        exams: plan.exams.map(copyExam), assignments: { ...plan.assignments, subjects: { ...plan.assignments.subjects } } }, subjectsOf(g).length ? subjectsOf(g) : active);
      await (hasPlan(g.key) ? plans.update(target.id, target) : plans.create(target));
    }
  };

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-3">{back}<h3 className="font-semibold">{open.name}: configure exams</h3></div>
    <div role="tablist" aria-label={`Grades of ${open.name}`} className="flex flex-wrap gap-2">{own.map((g) =>
      <button key={g.key} type="button" role="tab" aria-selected={g.key === group.key} onClick={() => setPicked(g.key)}
        className={cn("flex items-center gap-2 rounded-full border px-3 py-1 text-sm", g.key === group.key ? "border-secondary bg-info-container font-semibold text-secondary" : "border-outline-variant text-on-surface-variant")}>
        {g.title}{hasPlan(g.key) ? <Check size={12} className="text-success" /> : <span className="text-xs text-warning">not set up</span>}</button>)}</div>
    <PlanEditor key={group.key + (savedPlan ? ":saved" : "") + ":" + sittings.map((k) => k.key).join(",")} title={group.title} exists={!!savedPlan}
      initial={withKinds(readPlan(group.key, savedPlan), sittings)} periods={periods} hierarchy={open.name} kinds={kinds} sittings={sittings} word={open.periodLabel}
      subjects={subjects} gradeHasSubjects={ownSubjects.length > 0}
      copyFrom={otherPlans.map((g) => ({ key: g.key, title: g.title, plan: readPlan(g.key, plans.rows.find((p) => p.id === planId(g.key))) }))}
      onSave={(plan) => (savedPlan ? plans.update(plan.id, plan) : plans.create(plan))}
      applyTo={otherGrades.length ? { titles: otherGrades.map((g) => g.title), hierarchy: open.name, run: applyToOthers } : undefined}
      onSaved={() => setOpenId(null)} />
  </div>;
}

/** A grade's saved exams and assignments, in full, on the overview; "Configure" opens them. */
function GradeSummary({ title, periods, sittings, word, subjects, plan, onConfigure }: {
  title: string; periods: YearPeriod[]; sittings: ExamSitting[]; word: PeriodLabel; subjects: string[]; plan?: AssessmentPlan; onConfigure: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [shown, setShown] = useState<ExamSitting | null>(null);
  const configureButton = (done: boolean) => <Button size="sm" variant={done ? "outline" : "primary"} aria-label={`Configure ${title}`} onClick={onConfigure}><Pencil size={14} />Configure</Button>;
  if (!plan) return <li aria-label={`${title} summary`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-outline-variant p-3">
    <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{title}</span><Badge tone="warning">Not set up</Badge>
      <span className="text-sm text-on-surface-variant">No exams or assignments saved yet.</span></p>
    {configureButton(false)}</li>;
  const full = withKinds(plan, sittings);
  const ea = plan.examAttendance;
  const a = plan.assignments;
  const lower = word.toLowerCase();
  const withAssignments = subjects.filter((s) => subjectAssignments(a, s).enabled);
  const sat = sittings.filter((k) => planExamFor(full, k).included).length;
  const digest = [`${sat} of ${sittings.length} exams sat`, ea.enabled ? `${ea.percent}% attendance` : "no attendance minimum",
    a.enabled ? `${a.count} assignments ${a.scope === "term" ? `per ${lower}` : "a year"}` : "no assignments"].join(" · ");
  return <li aria-label={`${title} summary`} className="rounded-lg border border-outline-variant/60">
    <div className="flex flex-wrap items-center justify-between gap-2 p-3">
      <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} ${title} details`} onClick={() => setExpanded(!expanded)}
        className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left">
        {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <span className="font-semibold">{title}</span><Badge tone="success">Configured</Badge>
        <span className="text-sm text-on-surface-variant">{digest}</span>
      </button>
      {configureButton(true)}
    </div>
    {expanded && <div className="space-y-3 border-t border-outline-variant/60 p-3">
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
      <dt className="font-medium">Attendance to sit</dt>
      <dd className="text-on-surface-variant">{ea.enabled ? `${ea.percent}% ${ea.basis === "subject" ? "of each subject's attendance, for that paper" : "overall attendance"}` : "No minimum"}</dd>
      <dt className="font-medium">Assignments</dt>
      <dd className="text-on-surface-variant">{a.enabled ? `${a.count} per subject ${a.scope === "term" ? `each ${lower}` : "in the year"}, ${a.maxMarks} marks each · ${withAssignments.length} of ${subjects.length} subjects` : "None"}</dd>
    </dl>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr>
        <th className="p-2">{word}</th><th className="p-2">Exam</th><th className="p-2">Subjects</th><th className="p-2">Out of</th><th className="p-2">Qn paper marking schemes</th><th className="p-2">Attendance</th>
      </tr></thead>
      <tbody>{periods.map((term) => sittings.filter((k) => k.termId === term.id).map((k, i) => {
        const exam = planExamFor(full, k);
        const sitting = examSubjects(exam, subjects);
        const marks = examMarksText(exam, subjects);
        const papers = sitting.filter((s) => examSubject(exam, s).paper.length > 0).length;
        const rule = examAttendanceRule(plan, exam);
        return <tr key={k.key} className={cn("border-t border-outline-variant/50", exam.included && "cursor-pointer hover:bg-surface-container-low")} aria-label={`${title} ${k.name}`}
          onClick={exam.included ? () => setShown(k) : undefined}>
          <td className="p-2 font-medium">{i === 0 ? term.name : ""}</td>
          <td className="p-2">{exam.included ? <button type="button" className="font-medium text-secondary hover:underline" aria-label={`Question breakdown of ${k.name}`}
            onClick={(e) => { e.stopPropagation(); setShown(k); }}>{k.name}</button> : k.name}</td>
          {exam.included ? <>
            <td className="p-2 text-on-surface-variant" title={sitting.join(", ")}>{sitting.length === subjects.length ? `All ${subjects.length}` : `${sitting.length} of ${subjects.length}`}</td>
            <td className="p-2 text-on-surface-variant">{marks || "—"}</td>
            <td className={cn("p-2", papers === sitting.length && papers ? "text-success" : "text-on-surface-variant")}>{papers ? `${papers} of ${sitting.length} set` : "Not set"}</td>
            <td className="p-2 text-on-surface-variant">{rule.enabled ? `${rule.percent}%` : "—"}</td>
          </> : <td className="p-2 text-on-surface-variant" colSpan={4}>Not sat</td>}
        </tr>;
      }))}</tbody>
    </table></div>
    <p className="text-xs text-on-surface-variant">Tap an exam to see its question breakdown.</p>
    </div>}
    {shown && <Modal open onClose={() => setShown(null)} width="max-w-3xl" title={`${title} · ${shown.name}`} subtitle={`${shown.termName} · question breakdown`}
      footer={<><Button variant="outline" onClick={() => { setShown(null); onConfigure(); }}><Pencil size={14} />Configure</Button><Button onClick={() => setShown(null)}>Done</Button></>}>
      <ExamBreakdown plan={plan} exam={planExamFor(full, shown)} subjects={subjects} />
    </Modal>}
  </li>;
}

/** Each examined subject of one exam: its marks, the attendance it needs and its question paper, section by section. */
function ExamBreakdown({ plan, exam, subjects }: { plan: AssessmentPlan; exam: PlanExam; subjects: string[] }) {
  const sitting = examSubjects(exam, subjects);
  const left = subjects.filter((s) => !sitting.includes(s));
  if (!sitting.length) return <p className="text-sm text-on-surface-variant">No subjects are examined in this exam.</p>;
  return <div className="space-y-4">
    {sitting.map((subject) => {
      const row = examSubject(exam, subject);
      const total = paperTotal(row.paper);
      const attendance = subjectAttendance(plan, exam, subject);
      return <section key={subject} aria-label={`${subject} breakdown`} className="space-y-2 rounded-lg border border-outline-variant/60 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold">{subject}</p>
          <p className="text-sm text-on-surface-variant">Out of {row.maxMarks} · pass {row.passMarks}{attendance !== null ? ` · ${attendance}% attendance` : ""}</p>
        </div>
        {row.paper.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr>
            <th className="p-2">Section</th><th className="p-2">Questions</th><th className="p-2">Marks each</th><th className="p-2">Answer</th><th className="p-2">Marks</th>
          </tr></thead>
          <tbody>{row.paper.map((section) => <tr key={section.key} className="border-t border-outline-variant/50">
            <td className="p-2 font-medium">{section.name}</td>
            <td className="p-2">{section.questions}</td>
            <td className="p-2">{section.marks}</td>
            <td className="p-2">{section.attempt < section.questions ? `Any ${section.attempt} of ${section.questions}` : "All"}</td>
            <td className="p-2 font-mono">{section.attempt * section.marks}</td>
          </tr>)}
          <tr className="border-t border-outline-variant font-semibold">
            <td className="p-2">Total</td><td className="p-2">{paperQuestions(row.paper)}</td><td className="p-2" /><td className="p-2" />
            <td className={cn("p-2 font-mono", total !== row.maxMarks && "text-warning")}>{total}{total !== row.maxMarks ? ` (out of ${row.maxMarks})` : ""}</td>
          </tr></tbody>
        </table></div> : <p className="text-sm text-on-surface-variant">No qn paper marking scheme set yet.</p>}
      </section>;
    })}
    {left.length > 0 && <p className="text-sm text-on-surface-variant">Not examined: {left.join(", ")}</p>}
  </div>;
}

/** "Internal exam ×2, Semester exam" for one term. */
const termExams = (kinds: ExamKind[], termId: string) =>
  kinds.filter((k) => (k.perPeriod[termId] ?? 0) > 0).map((k) => (k.perPeriod[termId]! > 1 ? `${k.name} ×${k.perPeriod[termId]}` : k.name)).join(", ");

function PlanEditor({ title, exists, initial, periods, hierarchy, kinds, sittings, word, subjects, gradeHasSubjects, copyFrom, onSave, applyTo, onSaved }: {
  title: string; exists: boolean; initial: AssessmentPlan; periods: YearPeriod[]; hierarchy: string; kinds: ExamKind[]; sittings: ExamSitting[]; word: PeriodLabel; subjects: string[]; gradeHasSubjects: boolean;
  copyFrom: { key: string; title: string; plan: AssessmentPlan }[];
  onSave: (plan: AssessmentPlan) => Promise<unknown>;
  /** the other grades of the hierarchy, to give them this grade's settings */
  applyTo?: { titles: string[]; hierarchy: string; run: (plan: AssessmentPlan) => Promise<unknown> };
  /** after a save: back to the summary */
  onSaved?: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ key: string; step: number } | null>(null);
  const edit = (next: AssessmentPlan) => { setDraft(next); setDirty(true); setError(""); };
  const editExam = (key: string, patch: Partial<PlanExam>) => edit({ ...draft, exams: draft.exams.map((e) => (e.key === key ? { ...e, ...patch } : e)) });
  const a = draft.assignments;
  const editAssignments = (patch: Partial<AssessmentPlan["assignments"]>) => edit({ ...draft, assignments: { ...a, ...patch } });
  const editSubject = (subject: string, patch: Partial<PlanSubjectAssignments>) => {
    const own = a.subjects[subject] ?? { enabled: true, count: null, maxMarks: null };
    editAssignments({ subjects: { ...a.subjects, [subject]: { ...own, ...patch } } });
  };
  const lower = word.toLowerCase();
  const terms = Math.max(1, periods.length);
  const ea = draft.examAttendance;
  const editAttendance = (patch: Partial<AssessmentPlan["examAttendance"]>) => edit({ ...draft, examAttendance: { ...ea, ...patch } });
  /** gives every other sitting of the same exam this sitting's settings */
  const applyToKind = (from: ExamSitting) => {
    const source = planExamFor(draft, from);
    const others = sittings.filter((k) => k.kind === from.kind && k.key !== from.key);
    edit({ ...draft, exams: draft.exams.map((e) => (others.some((k) => k.key === e.key) ? { ...copyExam(source), key: e.key } : e)) });
    toast(`Every ${from.kindName} now has the settings of ${from.name}`);
  };

  const [confirmApply, setConfirmApply] = useState(false);
  const save = async (toOthers = false) => {
    const problem = planError(draft, subjects, sittings);
    if (problem) { setConfirmApply(false); return setError(problem); }
    setBusy(true);
    try {
      const clean = cleanPlan(draft, subjects);
      if (dirty || !exists) await onSave(clean);
      if (toOthers && applyTo) await applyTo.run(clean);
      setDraft(clean); setDirty(false); setOpen(null); setConfirmApply(false);
      toast(toOthers && applyTo ? `${title}'s exams and assignments applied to ${applyTo.titles.join(", ")}` : `${title} exams and assignments saved`);
      onSaved?.();
    } catch (cause) {
      setError("Could not save: " + errText(cause));
    } finally { setBusy(false); }
  };

  return <fieldset disabled={busy} className="space-y-8" aria-label={`${title} exams and assignments`}>
    <section aria-label="Structure of the year" className="space-y-1 rounded-lg bg-surface-container-low p-3 text-sm">
      <p>{hierarchy ? <>{title} follows the <b>{hierarchy}</b> hierarchy:</> : <>{title} has no academic hierarchy yet.</>}{" "}<a href={STRUCTURE_LINK} className="font-semibold text-secondary hover:underline">{hierarchy ? "Change it" : "Set it up"} in Academic Year</a></p>
      {periods.length > 0 && <ul className="text-on-surface-variant">{periods.map((p) => <li key={p.id}><span className="font-medium text-on-surface">{p.name}</span>: {termExams(kinds, p.id) || "no exams"}</li>)}</ul>}
    </section>
    <section aria-label="Attendance to sit exams" className="space-y-3 rounded-lg border border-outline-variant/60 p-4">
      <label className="flex items-center gap-2 text-sm font-semibold"><Checkbox checked={ea.enabled} onChange={(e) => editAttendance({ enabled: e.target.checked })} />Minimum attendance to sit exams</label>
      {ea.enabled ? <>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Attendance needed (%)" className="w-44"><Input type="number" min={0} max={100} value={ea.percent} onChange={(e) => editAttendance({ percent: Number(e.target.value) })} /></Field>
          <fieldset><legend className="mb-1.5 text-xs font-semibold text-on-surface-variant">Counted on</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="exam-attendance-basis" checked={ea.basis === "overall"} onChange={() => editAttendance({ basis: "overall" })} />Overall attendance, for the whole exam</label>
              <label className="flex items-center gap-2"><input type="radio" name="exam-attendance-basis" checked={ea.basis === "subject"} onChange={() => editAttendance({ basis: "subject" })} />Each subject&apos;s attendance, for that subject&apos;s paper</label>
            </div></fieldset>
        </div>
        <p className="text-xs text-on-surface-variant">Students below this are not allowed to sit. Each exam can change it in its first step{ea.basis === "subject" ? ", and each subject in the Marks step" : ""}.</p>
      </> : <p className="text-xs text-on-surface-variant">Off: every student may sit every exam.</p>}
    </section>
    <section aria-label="Exams" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-semibold">Exams of {title}{!exists && <Badge tone="warning" className="ml-2">Not saved yet</Badge>}</h3>
          <p className="text-sm text-on-surface-variant">Every exam of the grade&apos;s academic hierarchy, {lower} by {lower}. Configure each one on its own: its subjects, then the marks and qn paper marking scheme of each subject.</p></div>
        {copyFrom.length > 0 && sittings.length > 0 && <Select aria-label="Copy from grade" value="" onChange={(e) => {
          const from = copyFrom.find((c) => c.key === e.target.value);
          if (!from) return;
          const copied = withKinds(from.plan, sittings).exams.filter((x) => sittings.some((k) => k.key === x.key)).map(copyExam);
          edit(withKinds({ ...draft, exams: [...copied, ...draft.exams.filter((x) => !copied.some((c) => c.key === x.key))], assignments: { ...from.plan.assignments, subjects: {} } }, sittings));
          setOpen(null);
        }}><option value="">Copy from…</option>{copyFrom.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}</Select>}
      </div>
      {!gradeHasSubjects && <p className="rounded-lg border border-dashed border-outline-variant p-3 text-sm text-on-surface-variant">{title} has no subjects set yet, so every school subject is offered. Set the grade&apos;s subjects under Classes &amp; Sections to narrow the list.</p>}
      {!kinds.length && <p className="rounded-lg border border-outline-variant/60 p-4 text-center text-sm text-on-surface-variant">
        No exams yet: give {title} an academic hierarchy, with the exams of each {lower}, in <a href={STRUCTURE_LINK} className="font-semibold text-secondary hover:underline">Academic Year</a>; they then appear here.</p>}
      {periods.map((term) => {
        const own = sittings.filter((k) => k.termId === term.id);
        if (!own.length) return null;
        return <div key={term.id} className="space-y-2" role="group" aria-label={`${term.name} exams`}>
          <p className="text-sm font-semibold">{term.name}</p>
          <ul className="space-y-2 border-l-2 border-outline-variant/60 pl-3">{own.map((kind) => {
            const exam = planExamFor(draft, kind);
            const sitting = examSubjects(exam, subjects);
            const isOpen = open?.key === kind.key && exam.included;
            const rule = examAttendanceRule(draft, exam);
            return <li key={kind.key} className={cn("rounded-lg border border-outline-variant/60", !exam.included && "opacity-70")} aria-label={`${kind.name} exam`}>
              <div className="flex flex-wrap items-center gap-3 p-3">
                <Checkbox aria-label={`${title} sits ${kind.name}`} checked={exam.included} onChange={(e) => { editExam(kind.key, { included: e.target.checked }); if (!e.target.checked && isOpen) setOpen(null); }} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{kind.name}{kind.short && <span className="ml-2 font-mono text-xs text-outline">{kind.short}</span>}</p>
                  <p className="text-xs text-on-surface-variant">{exam.included ? `${sitting.length} of ${subjects.length} subjects · out of ${examMarksText(exam, subjects) || exam.maxMarks}${rule.enabled ? ` · ${rule.percent}% attendance${rule.basis === "subject" ? " per subject" : ""}` : ""}` : `${title} does not sit it`}</p>
                </div>
                {exam.included && <Button size="sm" variant={isOpen ? "outline" : "primary"} aria-label={`Configure ${kind.name}`} onClick={() => setOpen(isOpen ? null : { key: kind.key, step: 0 })}><Pencil size={14} />{isOpen ? "Close" : "Configure"}</Button>}
              </div>
              {isOpen && <ExamSteps exam={exam} label={kind.name} subjects={subjects} attendance={ea} step={open.step} setStep={(step) => setOpen({ key: kind.key, step })}
                onChange={(patch) => editExam(kind.key, patch)} onDone={() => setOpen(null)}
                applyAll={kind.ofYear > 1 ? { label: `Use for every ${kind.kindName}`, run: () => applyToKind(kind) } : undefined} />}
            </li>;
          })}</ul>
        </div>;
      })}
    </section>

    <section aria-label="Assignments" className="space-y-3">
      <div><h3 className="font-semibold">Assignments of {title}</h3>
        <p className="text-sm text-on-surface-variant">Graded assignments set by subject teachers. Not every grade needs them.</p></div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={a.enabled} onChange={(e) => editAssignments({ enabled: e.target.checked })} />{title} has graded assignments</label>
      {a.enabled && <>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Assignments per subject" className="w-40"><Input type="number" min={1} max={50} value={a.count} onChange={(e) => editAssignments({ count: Number(e.target.value) })} /></Field>
          <Field label="When" className="w-36"><Select aria-label="Assignments when" value={a.scope} onChange={(e) => editAssignments({ scope: e.target.value as PlanScope })}>
            <option value="term">per {lower}</option><option value="year">per year</option></Select></Field>
          <Field label="Marks each" className="w-32"><Input type="number" min={1} value={a.maxMarks} onChange={(e) => editAssignments({ maxMarks: Number(e.target.value) })} /></Field>
        </div>
        <div className="overflow-x-auto rounded-lg border border-outline-variant/60"><table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr>
            <th className="p-2">Subject</th><th className="p-2">Has assignments</th><th className="p-2">How many</th><th className="p-2">Marks each</th><th className="p-2">In the year</th>
          </tr></thead>
          <tbody>{subjects.map((subject) => {
            const own = a.subjects[subject];
            const eff = subjectAssignments(a, subject);
            return <tr key={subject} className="border-t border-outline-variant/50">
              <td className="p-2 font-medium">{subject}</td>
              <td className="p-2"><Checkbox aria-label={`${subject} has assignments`} checked={own?.enabled ?? true} onChange={(e) => editSubject(subject, { enabled: e.target.checked })} /></td>
              <td className="p-2 w-24"><Input aria-label={`${subject} assignments`} type="number" min={1} disabled={!eff.enabled} placeholder={String(a.count)}
                value={own?.count ?? ""} onChange={(e) => editSubject(subject, { count: numberOr(e.target.value, null) })} /></td>
              <td className="p-2 w-24"><Input aria-label={`${subject} assignment marks`} type="number" min={1} disabled={!eff.enabled} placeholder={String(a.maxMarks)}
                value={own?.maxMarks ?? ""} onChange={(e) => editSubject(subject, { maxMarks: numberOr(e.target.value, null) })} /></td>
              <td className="p-2 text-on-surface-variant">{eff.enabled ? `${yearlyCount(eff.count, a.scope, terms)} × ${eff.maxMarks}` : "—"}</td>
            </tr>;
          })}</tbody>
        </table></div>
      </>}
    </section>

    {error && <p role="alert" className="text-sm text-error">{error}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy || (!dirty && exists)} onClick={() => save()}><Save size={16} />{busy ? "Saving…" : `Save ${title} exams & assignments`}</Button>
      {applyTo && !confirmApply && <Button variant="outline" disabled={busy} onClick={() => { setError(""); setConfirmApply(true); }}>
        <Copy size={16} />Apply to all other {applyTo.hierarchy} grades</Button>}
    </div>
    {applyTo && confirmApply && <div role="alertdialog" aria-label="Apply to other grades" className="space-y-3 rounded-lg border border-warning/60 bg-warning-container/30 p-4 text-sm">
      <p>This gives {applyTo.titles.join(", ")} the same exams, subjects, marks, qn paper marking schemes, attendance rule and assignments as {title}, and replaces what they have now. Each grade keeps only its own subjects; you can still change any grade afterwards.</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => save(true)}>{busy ? "Applying…" : `Yes, apply to ${applyTo.titles.length} ${applyTo.titles.length === 1 ? "grade" : "grades"}`}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setConfirmApply(false)}>Cancel</Button>
      </div>
    </div>}
  </fieldset>;
}

const STEPS = ["Exam", "Subjects", "Marks"];

/** The three steps of one exam: its out-of marks and attendance, its subjects, and each subject's marks and question paper. */
function ExamSteps({ exam, label, subjects, attendance, step, setStep, onChange, onDone, applyAll }: {
  exam: PlanExam; label: string; subjects: string[]; attendance: AssessmentPlan["examAttendance"]; step: number; setStep: (step: number) => void; onChange: (patch: Partial<PlanExam>) => void; onDone: () => void;
  /** copies this exam's settings to the other sittings of the same exam */
  applyAll?: { label: string; run: () => void };
}) {
  const [problem, setProblem] = useState("");
  const sitting = examSubjects(exam, subjects);
  const setSubject = (subject: string, patch: Partial<ExamSubject>) =>
    onChange({ subjects: { ...exam.subjects, [subject]: { ...examSubject(exam, subject), ...patch } } });
  const setAll = (included: boolean) => onChange({ subjects: Object.fromEntries(subjects.map((s) => [s, { ...examSubject(exam, s), included }])) });
  const check = (target: number) => (target > 1 && !sitting.length ? "Choose at least one subject" : "");
  const go = (target: number) => { const p = check(target); setProblem(p); if (!p) setStep(target); };

  return <div className="border-t border-outline-variant/60 bg-surface-container-low/50 p-4">
    <ol className="mb-4 flex flex-wrap gap-2" aria-label={`${label} steps`}>
      {STEPS.map((name, i) => <li key={name}><button type="button" aria-current={step === i ? "step" : undefined} onClick={() => go(i)}
        className={cn("flex items-center gap-2 rounded-full border px-3 py-1 text-sm", step === i ? "border-secondary bg-info-container font-semibold text-secondary" : "border-outline-variant text-on-surface-variant")}>
        <span className="grid size-5 place-items-center rounded-full bg-surface text-xs">{step > i ? <Check size={12} /> : i + 1}</span>{name}</button></li>)}
    </ol>

    {step === 0 && <div className="grid max-w-3xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Starting out-of marks" hint="Each subject can change it in Marks"><Input type="number" min={1} value={exam.maxMarks} onChange={(e) => { const next = withStartingMarks(exam, Number(e.target.value), subjects); onChange({ maxMarks: next.maxMarks, subjects: next.subjects }); }} /></Field>
      {attendance.enabled && <>
        <Field label="Attendance needed (%)" hint={`Empty: the grade's ${attendance.percent}%`}><Input type="number" min={0} max={100} placeholder={String(attendance.percent)}
          value={exam.minAttendance ?? ""} onChange={(e) => onChange({ minAttendance: e.target.value.trim() === "" ? null : Number(e.target.value) })} /></Field>
        <Field label="Attendance counted on"><Select value={exam.attendanceBasis ?? ""} onChange={(e) => onChange({ attendanceBasis: (e.target.value || null) as AttendanceBasis | null })}>
          <option value="">As the grade ({attendance.basis === "subject" ? "each subject" : "overall"})</option>
          <option value="overall">Overall attendance</option><option value="subject">Each subject&apos;s attendance</option></Select></Field>
      </>}
    </div>}

    {step === 1 && <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-on-surface-variant">Tick the subjects examined in {label}.</p>
        <Button size="sm" variant="ghost" onClick={() => setAll(true)}>Select all</Button>
        <Button size="sm" variant="ghost" onClick={() => setAll(false)}>Clear</Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{subjects.map((subject) => <label key={subject} className="flex items-center gap-2 rounded-lg border border-outline-variant/60 bg-surface p-2 text-sm">
        <Checkbox aria-label={`${subject} examined in ${label}`} checked={examSubject(exam, subject).included} onChange={(e) => setSubject(subject, { included: e.target.checked })} />{subject}</label>)}</div>
      <p className="text-xs text-on-surface-variant">{sitting.length} of {subjects.length} subjects chosen.</p>
    </div>}

    {step === 2 && <MarksStep exam={exam} subjects={sitting} label={label} setSubject={setSubject} onChange={onChange}
      subjectAttendance={(() => { const rule = examAttendanceRule({ examAttendance: attendance }, exam); return rule.enabled && rule.basis === "subject" ? rule.percent : null; })()} />}

    {problem && <p role="alert" className="mt-3 text-sm text-error">{problem}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      {step > 0 && <Button size="sm" variant="ghost" onClick={() => { setProblem(""); setStep(step - 1); }}>Back</Button>}
      {step < STEPS.length - 1 ? <Button size="sm" onClick={() => go(step + 1)}>Next: {STEPS[step + 1]}</Button>
        : <Button size="sm" onClick={onDone}><Check size={14} />Done</Button>}
      {applyAll && <Button size="sm" variant="outline" className="ml-auto" onClick={applyAll.run}>{applyAll.label}</Button>}
    </div>
  </div>;
}

/** Step 3: out-of and pass marks of each chosen subject, and its question paper. */
function MarksStep({ exam, subjects, label, setSubject, onChange, subjectAttendance }: {
  exam: PlanExam; subjects: string[]; label: string; setSubject: (subject: string, patch: Partial<ExamSubject>) => void; onChange: (patch: Partial<PlanExam>) => void;
  /** the exam's attendance % when it is counted per subject (each subject may change it), else null */
  subjectAttendance: number | null;
}) {
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  /** gives every other chosen subject the same marks and question paper as `from` */
  const applyToAll = (from: string) => {
    const source = examSubject(exam, from);
    onChange({ subjects: { ...exam.subjects, ...Object.fromEntries(subjects.filter((s) => s !== from).map((subject) =>
      [subject, { ...examSubject(exam, subject), maxMarks: source.maxMarks, passMarks: source.passMarks, paper: copyPaper(source.paper) }])) } });
  };
  return <div className="space-y-2" aria-label={`${label} marks`}>
    <p className="text-sm text-on-surface-variant">Set what each subject is out of, its pass marks{subjectAttendance !== null ? ", the attendance it needs (empty: the exam's)" : ""} and its qn paper marking scheme. Open a subject&apos;s paper and press &quot;Use for all subjects&quot; to give the rest the same marks and paper.</p>
    <div className="overflow-x-auto"><table className="w-full max-w-4xl text-left text-sm">
      <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr>
        <th className="p-2">Subject</th><th className="p-2">Out of</th><th className="p-2">Pass marks</th>{subjectAttendance !== null && <th className="p-2">Attendance %</th>}<th className="p-2">Qn paper marking scheme</th>
      </tr></thead>
      <tbody>{subjects.map((subject) => {
        const row = examSubject(exam, subject);
        const total = paperTotal(row.paper);
        return <Fragment key={subject}><tr className="border-t border-outline-variant/50">
          <td className="p-2 font-medium">{subject}</td>
          <td className="p-2 w-24"><Input aria-label={`${subject} out of`} type="number" min={1} value={row.maxMarks}
            onChange={(e) => { const maxMarks = Number(e.target.value); setSubject(subject, { maxMarks, ...(row.passMarks === defaultPassMarks(row.maxMarks) ? { passMarks: defaultPassMarks(maxMarks) } : {}) }); }} /></td>
          <td className="p-2 w-24"><Input aria-label={`${subject} pass marks`} type="number" min={0} value={row.passMarks} onChange={(e) => setSubject(subject, { passMarks: Number(e.target.value) })} /></td>
          {subjectAttendance !== null && <td className="p-2 w-24"><Input aria-label={`${subject} attendance needed`} type="number" min={0} max={100} placeholder={String(subjectAttendance)}
            value={row.minAttendance ?? ""} onChange={(e) => setSubject(subject, { minAttendance: e.target.value.trim() === "" ? null : Number(e.target.value) })} /></td>}
          <td className="p-2 whitespace-nowrap"><Button size="sm" variant="ghost" aria-expanded={openSubject === subject} aria-label={`${subject} qn paper marking scheme`}
            onClick={() => setOpenSubject(openSubject === subject ? null : subject)}>
            {openSubject === subject ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {row.paper.length ? <span className={total === row.maxMarks ? "" : "text-warning"}>{paperQuestions(row.paper)} questions · {total} marks</span> : "Set up"}</Button></td>
        </tr>
        {openSubject === subject && <tr><td colSpan={subjectAttendance !== null ? 5 : 4} className="p-2">
          <PaperEditor title={`${subject} · ${label}`} maxMarks={row.maxMarks} paper={row.paper} onChange={(paper) => setSubject(subject, { paper })}
            onUseForAll={subjects.length > 1 ? () => applyToAll(subject) : undefined} />
        </td></tr>}
        </Fragment>;
      })}</tbody>
    </table></div>
  </div>;
}

/** One subject's question paper (marking scheme) in an exam: sections of N questions × M marks, answer K. */
function PaperEditor({ title, maxMarks, paper, onChange, onUseForAll }: {
  title: string; maxMarks: number; paper: PaperSection[]; onChange: (paper: PaperSection[]) => void;
  /** gives every other chosen subject this subject's marks and paper */
  onUseForAll?: () => void;
}) {
  const set = (key: string, patch: Partial<PaperSection>) => onChange(paper.map((s) => {
    if (s.key !== key) return s;
    const next = { ...s, ...patch };
    // answering all is the usual case: keep "answer" in step with "questions" unless it was set lower on purpose
    if (patch.questions !== undefined && s.attempt === s.questions) next.attempt = patch.questions;
    return next;
  }));
  const total = paperTotal(paper);
  return <div className="space-y-2 rounded-lg border border-outline-variant/60 bg-surface p-3" aria-label={`${title} qn paper marking scheme`}>
    <p className="text-sm text-on-surface-variant">Marking scheme of {title}: the sections of the paper, how many questions each has and the marks per question. Set &quot;Answer&quot; lower than the questions for a choice (answer any 5 of 7).</p>
    {paper.length > 0 && <div className="overflow-x-auto"><table className="w-full max-w-3xl text-left text-sm">
      <thead className="t-label-caps !text-[11px] text-on-surface-variant"><tr>
        <th className="p-2">Section</th><th className="p-2">Questions</th><th className="p-2">Marks each</th><th className="p-2">Answer</th><th className="p-2">Marks</th><th className="p-2" />
      </tr></thead>
      <tbody>{paper.map((s) => <tr key={s.key} className="border-t border-outline-variant/50">
        <td className="p-2 min-w-36"><Input aria-label="Section name" value={s.name} onChange={(e) => set(s.key, { name: e.target.value })} /></td>
        <td className="p-2 w-24"><Input aria-label={`${s.name} questions`} type="number" min={1} value={s.questions} onChange={(e) => set(s.key, { questions: Number(e.target.value) })} /></td>
        <td className="p-2 w-24"><Input aria-label={`${s.name} marks each`} type="number" min={1} value={s.marks} onChange={(e) => set(s.key, { marks: Number(e.target.value) })} /></td>
        <td className="p-2 w-24"><Input aria-label={`${s.name} answer`} type="number" min={1} max={s.questions} value={s.attempt} onChange={(e) => set(s.key, { attempt: Number(e.target.value) })} /></td>
        <td className="p-2 font-mono">{s.attempt * s.marks}</td>
        <td className="p-2 text-right"><Button size="sm" variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => onChange(paper.filter((x) => x.key !== s.key))}><Trash2 size={14} className="text-error" /></Button></td>
      </tr>)}</tbody>
    </table></div>}
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" variant="outline" onClick={() => onChange([...paper, newPaperSection(paper.length)])}><Plus size={14} />Add section</Button>
      {paper.length > 0 && <span className={total === maxMarks ? "text-sm text-on-surface-variant" : "text-sm text-warning"}>
        {paperQuestions(paper)} questions · {total} marks{total === maxMarks ? "" : ` (the subject is out of ${maxMarks})`}</span>}
      {onUseForAll && <Button size="sm" variant="outline" className="ml-auto" title="Give every other subject of this exam the same out-of marks, pass marks and qn paper marking scheme" onClick={onUseForAll}>
        <Copy size={14} />Use for all subjects</Button>}
    </div>
  </div>;
}
