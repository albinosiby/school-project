"use client";
// /me/tests/{id}: one test — its schedule and settings, the results summary once it has ended, the actions the app
// offers for its status, each student's graded answer sheet (short answers marked here), and the question paper with
// the correct keys (previewPaper in online_tests_screen.dart).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BellRing, CalendarDays, ClipboardList, Clock, Copy, FileQuestion, ListChecks, PenLine, Play, Radio, ShieldCheck, Square, Trash2, Trophy, Users, type LucideIcon } from "lucide-react";
import { Badge, EmptyState, LoadingSkeleton, ProgressBar, useToast } from "@/components/ui";
import { Hero, IconTile, Panel, PortalHeader, Surface, TONE } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { todayIso } from "../shared";
import { useOnlineTests } from "./useOnlineTests";
import { NOT_TEACHING } from "./TestsView";
import { SECTIONS, SECTION_NAMES, actionsOf, addMins, answerText, autoGraded, dateLabel, fmtTime, resultFigures, sectionMarks, statusPill, totalMarks, type OnlineTest, type TestResult } from "./logic";

const btn = "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 shadow-sm transition text-sm font-semibold disabled:opacity-50";

export function TestDetail({ id }: { id: string }) {
  const { data, tests, ready, actions, resultsOf, markAnswer } = useOnlineTests();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!data.teaching) return NOT_TEACHING;
  if (!ready) return <LoadingSkeleton variant="details" label="Loading the test…" />;
  const t = tests.find((x) => x.id === id);
  if (!t) return <Surface><EmptyState title="Test not found" hint="It may have been deleted." action={<Link href="/me/tests" className="text-sm font-semibold text-secondary">Back to online tests</Link>} /></Surface>;

  const today = todayIso();
  const pill = statusPill(t, today);
  const can = actionsOf(t.status);
  const total = totalMarks(t.questions);
  const res = resultFigures(t);

  async function run(kind: "start" | "end" | "reuse" | "remove", test: OnlineTest) {
    if (kind === "end" && !window.confirm(`End "${test.title}"? Students will no longer be able to submit.`)) return;
    if (kind === "remove" && !window.confirm(`Delete "${test.title}"? This removes the test and its results.`)) return;
    setBusy(true);
    try {
      const out = await actions[kind](test);
      toast({ start: "Test is now live", end: "Test ended. Results summary ready", reuse: "Copied as a draft", remove: "Test deleted" }[kind]);
      if (kind === "remove") router.push("/me/tests");
      else if (kind === "reuse" && typeof out === "string") router.push(`/me/tests/${out}/edit`);
    } catch {
      toast("Could not update the test. Check your connection.", "error");
    }
    setBusy(false);
  }

  return <div className="mx-auto max-w-5xl space-y-6 pb-4">
    <PortalHeader className="!mb-0" back={{ href: "/me/tests", label: "Online tests" }} icon={FileQuestion} tone={pill.tone} title={t.title}
      eyebrow={<span className="inline-flex flex-wrap items-center gap-1.5 normal-case tracking-normal">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", TONE[pill.tone].bg, TONE[pill.tone].fg)}>{t.status === "live" ? <Radio size={12} /> : <CalendarDays size={12} />}{pill.label}</span>
        {t.code && <Badge>{t.code}</Badge>}<Badge>{t.type}</Badge>
      </span>}
      subtitle={`Class ${t.cls} • ${t.subject}`}
      actions={<>
        {can.edit && <Link href={`/me/tests/${t.id}/edit`} className={cn(btn, "border border-outline-variant bg-surface-container-lowest hover:border-secondary/40 hover:text-secondary")}><PenLine size={16} />Edit</Link>}
        {can.start && <button type="button" disabled={busy} onClick={() => run("start", t)} className={cn(btn, "bg-secondary text-on-secondary hover:bg-secondary-container")}><Play size={16} />Start now</button>}
        {can.end && <button type="button" disabled={busy} onClick={() => run("end", t)} className={cn(btn, "bg-error text-on-error hover:opacity-90")}><Square size={14} />End test & publish results</button>}
        {can.reuse && <button type="button" disabled={busy} onClick={() => run("reuse", t)} className={cn(btn, "bg-secondary text-on-secondary hover:bg-secondary-container")}><Copy size={16} />Reuse test</button>}
        {can.remove && <button type="button" disabled={busy} onClick={() => run("remove", t)} className={cn(btn, "!shadow-none text-error hover:bg-error-container")}><Trash2 size={16} />Delete</button>}
      </>} />

    {res && <Hero role="region" aria-label="Results">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <p className="text-[40px] leading-none font-extrabold tracking-tight tabular-nums">{res.avg}%</p>
        <p className="flex-1 pb-1 font-semibold text-white/90">class average</p>
        <p className="w-full rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/20 sm:w-auto">Pass mark {res.cutoffMarks}/{res.total} ({t.cutoff}%)</p>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {([["Submitted", `${res.submitted}/${res.students}`], ["Not submitted", res.missing], ["Highest", `${res.high}/${res.total}`], ["Lowest", `${res.low}/${res.total}`]] as const).map(([label, v]) =>
          <div key={label} className="min-w-0 rounded-lg bg-white/12 px-3.5 py-2.5 ring-1 ring-white/15"><dd className="text-xl font-bold tabular-nums">{v}</dd><dt className="truncate text-[11px] font-medium text-white/75">{label}</dt></div>)}
      </dl>
      <div className="mt-4"><ProgressBar value={res.submittedPct} className="!bg-white/20 [&>div]:!bg-white" /></div>
      <p className="mt-1.5 text-xs text-white/75">{res.submittedPct}% of the class submitted</p>
    </Hero>}

    <div className="grid gap-5 lg:grid-cols-5">
      <div className="space-y-5 lg:col-span-3">
        {(t.status === "live" || t.status === "completed") && <StudentResults t={t} results={resultsOf(t.id)} onMark={async (r, qid, m) => {
          try { await markAnswer(t, r, qid, m); toast("Marks saved"); } catch { toast("Could not save the marks. Check your connection.", "error"); }
        }} />}

        <Panel title="Question paper" icon={ListChecks} tone="purple" subtitle={`${t.nq} questions • ${total} marks • ${t.duration} mins`}>
          {!t.questions.length ? <EmptyState title="No questions yet" hint={can.edit ? "Edit the test to add questions." : undefined} />
            : <div className="space-y-5">{SECTIONS.map((s) => {
              const qs = t.questions.map((q, i) => [q, i] as const).filter(([q]) => q.section === s);
              if (!qs.length) return null;
              return <section key={s} aria-label={`Section ${s}`}>
                <h3 className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[0.08em] text-on-surface-variant uppercase"><span className="grid size-5 place-items-center rounded-md bg-info-container text-secondary">{s}</span>Section {s}: {SECTION_NAMES[s]} <span className="font-semibold text-outline">• {sectionMarks(t.questions, s)} marks</span></h3>
                <ol className="space-y-2.5">{qs.map(([q, i]) => <li key={q.id || i} className="rounded-md border border-outline-variant/70 bg-surface-container-low p-3.5">
                  <p className="font-semibold whitespace-pre-wrap">Q{i + 1}. {q.prompt} <span className="text-sm font-normal text-on-surface-variant">[{q.marks}]</span></p>
                  {q.options.length > 0 && <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">{q.options.map((o, k) =>
                    <li key={k} className={cn("rounded-[10px] px-2.5 py-1.5 text-sm", q.correct === k ? "bg-success-container font-semibold text-success" : "bg-surface-container-lowest text-on-surface-variant")}>{String.fromCharCode(65 + k)}. {o}{q.correct === k && <span className="sr-only"> (correct)</span>}</li>)}</ul>}
                  {q.type === "Short Answer" && <p className="mt-1 text-xs text-on-surface-variant">Short answer</p>}
                </li>)}</ol>
              </section>;
            })}</div>}
        </Panel>
      </div>

      <div className="lg:col-span-2">
        <Panel title="Schedule & settings" icon={CalendarDays} className="lg:sticky lg:top-4">
          <dl aria-label="Schedule and settings" className="space-y-1">
            <Info icon={CalendarDays} label="Date" value={dateLabel(t.date, true) || "—"} />
            <Info icon={Clock} label="Window" value={`${fmtTime(t.time)} – ${fmtTime(addMins(t.time, t.duration))}`} />
            <Info icon={Trophy} label="Paper" value={`${t.nq} questions • ${total} marks`} />
            <Info icon={Users} label="Students" value={`${t.students} enrolled`} />
          </dl>
          <div className="mt-4 flex flex-wrap gap-1.5">
            <Badge tone={t.proctor ? "brand" : "neutral"}><ShieldCheck size={12} />{t.proctor ? "Proctored" : "Not proctored"}</Badge>
            <Badge tone={t.grace ? "brand" : "neutral"}><Clock size={12} />{t.grace ? "5-min grace" : "No grace period"}</Badge>
            <Badge tone={t.notify ? "brand" : "neutral"}><BellRing size={12} />{t.notify ? "Parents notified" : "No notification"}</Badge>
            <Badge>{t.duration} mins</Badge>
          </div>
        </Panel>
      </div>
    </div>
  </div>;
}

/** Each submitted answer sheet: the score, and per question the answer with its marks; short answers get a marks box. */
function StudentResults({ t, results, onMark }: { t: OnlineTest; results: TestResult[]; onMark: (r: TestResult, questionId: string, marks: number) => Promise<void> }) {
  const pending = results.reduce((a, r) => a + r.pending, 0);
  return <Panel title="Student results" icon={ClipboardList} tone="success"
    subtitle={`${results.length} of ${t.students} submitted${pending ? ` • ${pending} short answer${pending === 1 ? "" : "s"} to mark` : ""}`}>
      {!results.length ? <EmptyState title="No submissions yet" hint={t.status === "live" ? "Answer sheets appear here as students submit." : undefined} />
        : <ul className="-mx-2 space-y-0.5">{results.map((r) => <li key={r.id}>
          <details className="group rounded-md open:bg-surface-container-low/60">
            <summary aria-label={`Result of ${r.name || r.studentId}`} className="flex cursor-pointer list-none items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-surface-container-low">
              <span className="grid size-9 shrink-0 place-items-center rounded-[30%] bg-info-container text-xs font-bold text-secondary tabular-nums">{r.roll ?? "—"}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{r.name || r.studentId}</span>
              {r.pending > 0 && <Badge tone="warning">{r.pending} to mark</Badge>}
              <span className="font-bold tabular-nums">{r.score}/{r.total}</span>
              <span className="w-12 text-right text-sm text-on-surface-variant tabular-nums">{r.percent}%</span>
            </summary>
            <ol className="space-y-2 px-2 pb-3">{t.questions.map((q, i) => <li key={q.id} className="rounded-md border border-outline-variant/70 bg-surface-container-lowest p-3 text-sm">
              <p className="font-semibold">Q{i + 1}. {q.prompt} <span className="font-normal text-on-surface-variant">[{q.marks}]</span></p>
              <p className="mt-1 whitespace-pre-wrap">{answerText(q, r.answers[q.id])}</p>
              {autoGraded(q) || r.answers[q.id] === undefined
                ? <p className="mt-1 text-xs text-on-surface-variant">{r.marks[q.id] ?? 0}/{q.marks} marks{autoGraded(q) ? " • auto-graded" : ""}</p>
                : <MarkBox key={`${r.id}_${q.id}_${r.manual[q.id] ?? ""}`} label={`Marks for Q${i + 1} of ${r.name || r.studentId}`} max={q.marks} value={r.manual[q.id]} onSave={(m) => onMark(r, q.id, m)} />}
            </li>)}</ol>
          </details>
        </li>)}</ul>}
  </Panel>;
}

function MarkBox({ label, max, value, onSave }: { label: string; max: number; value?: number; onSave: (marks: number) => Promise<void> }) {
  const [v, setV] = useState(value === undefined ? "" : String(value));
  const [busy, setBusy] = useState(false);
  const n = /^\d+$/.test(v.trim()) ? Number(v.trim()) : null;
  const ok = n !== null && n <= max;
  return <div className="mt-2 flex items-center gap-2">
    <input aria-label={label} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} className="h-9 w-16 rounded-[10px] border border-outline-variant bg-surface-container-lowest px-2 text-center text-sm tabular-nums focus:border-secondary focus:outline-none" />
    <span className="text-xs text-on-surface-variant">/ {max}{value === undefined ? " • not marked yet" : ""}</span>
    <button type="button" disabled={!ok || busy || n === value} onClick={async () => { setBusy(true); await onSave(n!); setBusy(false); }}
      className="ml-auto inline-flex h-9 cursor-pointer items-center rounded-[10px] bg-secondary px-3 text-sm font-semibold text-on-secondary disabled:opacity-50">Save</button>
  </div>;
}

function Info({ icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 py-1.5">
    <dt className="contents"><IconTile icon={icon} size={34} className="row-span-2" /><span className="text-xs text-on-surface-variant">{label}</span></dt>
    <dd className="col-start-2 truncate text-sm font-semibold">{value}</dd>
  </div>;
}
