"use client";
// Invigilation of an exam (exm_duties, data contract section 12.3): for each paper, who invigilates and how many
// minutes before the paper they report. Nothing else is asked: the first teacher assigned is the paper's chief
// invigilator (exm_papers.invigilatorId), the others are invigilators; the reporting time is the paper's start less
// the minutes chosen, the same for everyone on the paper. Teachers see their duties in the app and are notified.
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Search, X } from "lucide-react";
import { teachingStaff } from "@/features/ops/shared";
import { Badge, Button, Card, CardHeader, EmptyState, Select, useToast } from "@/components/ui";
import { compareGrades } from "@/lib/academicStreams";
import { useCollection } from "@/lib/useCollection";
import { fmtDate } from "@/lib/format";
import { examAction } from "./examService";
import { labelToClassId, fromMin, paperEnd, rosterOf, studentIdOf, staffClashes, toMin, type Slot, type StudentRow } from "./logic";
import type { Candidate, Cycle, Paper } from "./types";

export type DutyRole = "Chief Invigilator" | "Invigilator" | "Reliever";
export type Duty = {
  id: string; paperId: string; cycleId: string; staffId: string; role: DutyRole; hall: string; venue: string; date: string; start: string; end: string;
  grade: string; subject: string; code: string; classIds: string[]; candidates: number; status: "upcoming" | "completed"; reportBy: string; note?: string; createdAt: string;
};
type StaffRow = { id: string; name: string; department: string; staffRole?: string; status?: string };
/** The teacher's own notes on a duty (teacher app, ed_duty_state/{dutyId}_{staffId}); `swap` is set while a swap is asked for. */
type DutyState = { id: string; dutyId?: string; teacherId?: string; swap?: string; swapWith?: string; swapReason?: string; swapDecision?: string; swapGivenTo?: string; swapDecidedAt?: string; updatedAt?: string };
/** someone on a paper: a duty, or the paper's chief when the paper names one without a duty of its own */
type Entry = { key: string; staffId: string; duty?: Duty };

const MINUTES = [10, 15, 20, 30, 45, 60];
const DEFAULT_MINUTES = 30;
const t12 = (t?: string) => { if (!t || !t.includes(":")) return "--:--"; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };
const gradeName = (g: string) => (/^\d+$/.test(g) ? `Grade ${g}` : g);
/** "Term exam 2" of "Term exam 2 · Secondary classes": one exam of the year is one cycle per set of grades */
const examName = (c: Cycle) => c.title.split(" · ")[0] ?? c.title;
const classOf = (c: Candidate) => c.classId || labelToClassId(c.cls);

/** one line of the table: a paper, or one division of it when the paper is sat by more than one division */
type Row = { key: string; p: Paper; div?: { id: string; name: string }; count: number };

export function ExamDuties({ cycles, papers, defaultCycleId, initialGrade = "all" }: { cycles: Cycle[]; papers: Paper[]; defaultCycleId: string; initialGrade?: string }) {
  const toast = useToast();
  const duties = useCollection<Duty>("exm_duties");
  const candRows = useCollection<Candidate>("exm_candidates").rows;
  const students = useCollection<StudentRow>("students").rows;
  const cands = useMemo(() => rosterOf(candRows, students), [candRows, students]);
  const staff = teachingStaff(useCollection<StaffRow>("staff").rows);
  const states = useCollection<DutyState>("ed_duty_state");
  const [exam, setExam] = useState("");
  const [grade, setGrade] = useState(initialGrade);
  const [busy, setBusy] = useState("");
  /** minutes chosen for a line nobody is assigned to yet */
  const [chosen, setChosen] = useState<Record<string, number>>({});
  /** the Exams & Results page: every exam of the year, so the exam is chosen first, then one of its grades */
  const picker = cycles.length > 1;
  const examNames = [...new Set(cycles.map(examName))];
  const [today] = useState(() => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10));
  const examCards = examNames.map((n) => {
    const ids = new Set(cycles.filter((c) => examName(c) === n).map((c) => c.id));
    const own = papers.filter((p) => ids.has(p.cycleId) && !["Postponed", "Cancelled"].includes(p.scheduleStatus || ""));
    const days = own.map((p) => p.date).filter(Boolean).sort(), start = days[0] ?? "", end = days[days.length - 1] ?? "";
    return { name: n, start, end, papers: own.length, grades: new Set(own.map((p) => p.grade)).size, open: own.filter((p) => !p.invigilatorId && !duties.rows.some((d) => d.paperId === p.id)).length,
      state: !start ? "" : today < start ? "Upcoming" : today > end ? "Over" : "Ongoing" };
  });
  const examCycles = picker ? cycles.filter((c) => examName(c) === exam) : cycles.filter((c) => c.id === defaultCycleId);
  /** opened for one grade (the exam page of a grade): no choice of grade, only of its divisions */
  const oneGrade = initialGrade !== "all";
  const name = (id?: string) => staff.find((s) => s.id === id)?.name ?? (id || "");
  const sitting = (p: Paper) => p.studentIds ? cands.filter((candidate) => p.studentIds!.includes(studentIdOf(candidate))) : p.classIds?.length ? cands.filter((c) => p.classIds!.includes(classOf(c))) : cands.filter((c) => c.grade === p.grade);

  // everyone's time on every paper of every exam: a teacher is offered only for papers at which they are free
  const slots: Slot[] = useMemo(() => {
    const byId = new Map(papers.map((p) => [p.id, p]));
    const out: Slot[] = [];
    for (const p of papers) if (p.invigilatorId) out.push({ key: `chief_${p.id}`, staffId: p.invigilatorId, paperId: p.id, date: p.date, start: p.start, end: paperEnd(p), label: `${gradeName(p.grade)} ${p.subject}` });
    for (const d of duties.rows) {
      const p = byId.get(d.paperId);
      out.push({ key: d.id, staffId: d.staffId, paperId: d.paperId, date: p?.date ?? d.date, start: p?.start ?? d.start, end: p ? paperEnd(p) : d.end, label: p ? `${gradeName(p.grade)} ${p.subject}` : `${gradeName(d.grade)} ${d.subject}` });
    }
    return out;
  }, [papers, duties.rows]);
  const clashes = (staffId: string, p: Paper) => staffClashes(slots, staffId, { ...p, end: paperEnd(p) });

  const cyclePapers = papers.filter((p) => examCycles.some((c) => c.id === p.cycleId) && !["Postponed", "Cancelled"].includes(p.scheduleStatus || ""));
  const grades = [...new Set(cyclePapers.map((p) => p.grade))].sort(compareGrades);
  const shownGrade = grade === "all" || grades.includes(grade) ? grade : "all";
  const view = cyclePapers.filter((p) => (shownGrade === "all" ? !picker : p.grade === shownGrade)).sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || (a.start ?? "").localeCompare(b.start ?? "") || compareGrades(a.grade, b.grade));
  const allRows: Row[] = view.flatMap((p) => {
    const who = sitting(p), by = new Map<string, { id: string; name: string; count: number }>();
    for (const c of who) { const id = classOf(c), d = by.get(id) ?? { id, name: c.section || c.cls.split("-").pop() || "", count: 0 }; d.count++; by.set(id, d); }
    const divs = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
    return divs.length < 2 ? [{ key: p.id, p, count: who.length }] : divs.map((d) => ({ key: `${p.id}|${d.id}`, p, div: d, count: d.count }));
  });
  const divisions = shownGrade === "all" ? [] : [...new Set(allRows.flatMap((r) => (r.div ? [r.div.name] : [])))].sort();
  const rows = allRows;
  // one grade with more than one division: each division is listed on its own, under its name
  const groups = divisions.length > 1
    ? [...divisions.map((d) => ({ title: `${gradeName(shownGrade)} ${d}`, list: rows.filter((r) => r.div?.name === d) })), { title: `${gradeName(shownGrade)}: all divisions together`, list: rows.filter((r) => !r.div) }].filter((g) => g.list.length)
    : [{ title: "", list: rows }];
  const titleOf = (r: Row) => `${r.p.subject}, ${gradeName(r.p.grade)}${r.div ? ` ${r.div.name}` : ""}`;
  /** a duty without classes, or with all of the paper's, covers every division */
  const entriesOf = (r: Row): Entry[] => {
    const p = r.p;
    const own = duties.rows.filter((d) => d.paperId === p.id && (!r.div || !d.classIds?.length || d.classIds.includes(r.div.id)))
      .sort((a, b) => (a.role === "Chief Invigilator" ? 0 : 1) - (b.role === "Chief Invigilator" ? 0 : 1) || name(a.staffId).localeCompare(name(b.staffId)));
    return [...(p.invigilatorId && !duties.rows.some((d) => d.paperId === p.id && d.staffId === p.invigilatorId) ? [{ key: `paper_${p.id}`, staffId: p.invigilatorId }] : []), ...own.map((d) => ({ key: d.id, staffId: d.staffId, duty: d }))];
  };
  /** teachers free for this paper: not on it already (any division), and on no other paper at that date and time */
  const freeFor = (p: Paper) => {
    const on = new Set([p.invigilatorId, ...duties.rows.filter((d) => d.paperId === p.id).map((d) => d.staffId)]);
    return staff.filter((s) => !on.has(s.id) && !clashes(s.id, p).length);
  };
  // Swap requests of this exam: a teacher asked in the app to hand a duty to a colleague. The office decides here.
  const requests = states.rows.filter((st) => st.swap && st.dutyId && st.teacherId).flatMap((st) => {
    const duty = duties.rows.find((d) => d.id === st.dutyId && d.staffId === st.teacherId);
    const p = cyclePapers.find((x) => x.id === (duty?.paperId ?? st.dutyId!.replace(/^chief_/, "")));
    if (!p || (!duty && p.invigilatorId !== st.teacherId) || (shownGrade !== "all" && p.grade !== shownGrade)) return [];
    const wanted = staff.find((s) => s.name.trim().toLowerCase() === (st.swapWith ?? "").trim().toLowerCase());
    return [{ st, duty, p, wanted, from: st.teacherId! }];
  });
  const asked = new Set(requests.map((q) => `${q.p.id}|${q.from}`));
  const decide = (q: (typeof requests)[number], to?: StaffRow) => run(q.st.id, async () => {
    if (to) await examAction(q.p.cycleId, "duty", {
      paperId: q.p.id, dutyId: q.duty?.id ?? `chief_${q.p.id}`, staffId: to.id, role: q.duty?.role ?? "Chief Invigilator", reportBy: q.duty?.reportBy || reportBy(q.p, DEFAULT_MINUTES),
      hall: q.duty?.hall ?? "", venue: q.duty?.venue ?? q.p.venue ?? "", note: q.duty?.note ?? "", candidates: q.duty?.candidates ?? sitting(q.p).length, ...(q.duty?.classIds?.length ? { classIds: q.duty.classIds } : {}),
    });
    await states.update(q.st.id, { swap: "", swapWith: "", swapDecision: to ? "approved" : "declined", swapGivenTo: to?.name ?? "", swapDecidedAt: new Date().toISOString() });
  }, to ? `${q.p.subject}: duty moved from ${name(q.from)} to ${to.name}; both are told` : `Swap request of ${name(q.from)} declined; the teacher is told`);
  const minutesOf = (r: Row, entries: Entry[]) => {
    const saved = entries.find((e) => e.duty?.reportBy)?.duty?.reportBy;
    return chosen[r.key] ?? (saved && r.p.start ? Math.max(0, toMin(r.p.start) - toMin(saved)) : DEFAULT_MINUTES);
  };
  const reportBy = (p: Paper, minutes: number) => fromMin(Math.max(0, toMin(p.start) - minutes));
  const unassigned = rows.filter((r) => !entriesOf(r).length).length;

  const run = async (key: string, work: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try { await work(); toast(done); } catch (e) { toast(e instanceof Error ? e.message : "Could not update the invigilation", "error"); } finally { setBusy(""); }
  };
  const dutyOf = (r: Row, staffId: string, role: DutyRole, minutes: number, old?: Duty, fresh = false) => ({
    paperId: r.p.id, staffId, role, reportBy: reportBy(r.p, minutes), hall: old?.hall ?? "", venue: old?.venue ?? r.p.venue ?? "", note: old?.note ?? "",
    candidates: old?.candidates ?? (fresh ? r.count : sitting(r.p).length),
    ...(old ? { classIds: old.classIds ?? [] } : fresh && r.div ? { classIds: [r.div.id] } : {}),
    ...(old ? { dutyId: old.id } : role === "Chief Invigilator" ? { dutyId: `chief_${r.p.id}` } : {}),
  });
  const assign = (r: Row, staffId: string, minutes: number) => run(r.key, () => examAction(r.p.cycleId, "duty", dutyOf(r, staffId, r.p.invigilatorId ? "Invigilator" : "Chief Invigilator", minutes, undefined, true)), `${name(staffId)} assigned to ${titleOf(r)}; teacher notified`);
  const remove = (r: Row, e: Entry) => run(r.key, () => e.duty
    ? examAction(r.p.cycleId, "duty", { paperId: r.p.id, dutyId: e.duty.id, remove: true })
    : examAction(r.p.cycleId, "schedule", { changes: [{ paperId: r.p.id, revision: r.p.scheduleRevision || 0, date: r.p.date, start: r.p.start, duration: r.p.duration, venue: r.p.venue, invigilatorId: "", scheduleStatus: "Scheduled" }], reason: "Invigilator removed", notify: true }),
  `${name(e.staffId)} removed from ${titleOf(r)}`);
  /** The reporting time is the same for everyone on the line: each duty is saved again with the new time. */
  const setMinutes = (r: Row, entries: Entry[], minutes: number) => {
    setChosen((old) => ({ ...old, [r.key]: minutes }));
    if (!entries.length) return;
    return run(r.key, async () => {
      for (const e of entries) await examAction(r.p.cycleId, "duty", dutyOf(r, e.staffId, e.duty?.role ?? "Chief Invigilator", minutes, e.duty));
    }, `${titleOf(r)}: report ${minutes} minutes before, by ${t12(reportBy(r.p, minutes))}`);
  };

  return (
    <Card className="min-w-0 overflow-hidden" id="duties" role="region" aria-label="Invigilation">
      <CardHeader title="Invigilation" subtitle="Assign the invigilators of each paper and how early they report. Teachers see their duties in the app and are notified."
        actions={<div className="flex flex-wrap items-center gap-2">
          {unassigned > 0 && <Badge tone="warning">{unassigned} paper{unassigned === 1 ? "" : "s"} without an invigilator</Badge>}
          {!picker && !oneGrade && grades.length > 1 && <Select aria-label="Grade" value={shownGrade} onChange={(e) => setGrade(e.target.value)} className="!w-40"><option value="all">All grades</option>{grades.map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}</Select>}
        </div>} />
      {picker && <div className="space-y-3 px-5 pb-4">
        <div role="group" aria-label="Exam"><p className="t-label-caps mb-1.5 !text-[11px] text-on-surface-variant">1. Choose the exam</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{examCards.map((x) => <button key={x.name} type="button" aria-pressed={x.name === exam} aria-label={x.name} onClick={() => { setExam(x.name); setGrade("all"); }}
            className={`rounded-lg border p-4 text-left transition ${x.name === exam ? "border-secondary bg-secondary/10 ring-1 ring-secondary" : "border-outline-variant/70 bg-surface-container-lowest hover:border-secondary"}`}>
            <span className="flex items-start justify-between gap-2"><span className="font-semibold">{x.name}</span>{x.state && <Badge tone={x.state === "Ongoing" ? "success" : x.state === "Upcoming" ? "info" : "neutral"}>{x.state}</Badge>}</span>
            <span className="mt-1 block text-sm text-on-surface-variant">{x.start ? `${fmtDate(x.start)}${x.end && x.end !== x.start ? ` – ${fmtDate(x.end)}` : ""}` : "Dates not set"}</span>
            <span className="mt-2 block text-xs text-on-surface-variant">{x.grades} grade{x.grades === 1 ? "" : "s"} · {x.papers} paper{x.papers === 1 ? "" : "s"}</span>
            {x.papers > 0 && <span className={`mt-1 block text-xs font-medium ${x.open ? "text-warning" : "text-success"}`}>{x.open ? `${x.open} without an invigilator` : "All papers assigned"}</span>}
          </button>)}</div></div>
        {exam && <div role="group" aria-label="Grade"><p className="t-label-caps mb-1.5 !text-[11px] text-on-surface-variant">2. Choose the grade</p>
          <div className="flex flex-wrap gap-2">{grades.map((g) => <Pill key={g} on={g === shownGrade} onClick={() => { setGrade(g); }}>{gradeName(g)}</Pill>)}
            {!grades.length && <span className="text-sm text-on-surface-variant">This exam has no published timetable yet.</span>}</div></div>}
      </div>}
      {requests.length > 0 && <section aria-label="Swap requests" className="mx-5 mb-4 rounded-lg border border-warning/40 bg-warning-container/40 p-4">
        <h4 className="font-semibold">Swap requests <Badge tone="warning">{requests.length}</Badge></h4>
        <ul className="mt-2 divide-y divide-outline-variant/50">{requests.map((q) => {
          const free = freeFor(q.p), ok = !!q.wanted && free.some((s) => s.id === q.wanted!.id), working = busy === q.st.id;
          return <li key={q.st.id} aria-label={`Swap request of ${name(q.from)}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-64 flex-1">
              <p><b>{name(q.from)}</b> asks to give <b>{q.p.subject}, {gradeName(q.p.grade)}</b> ({q.p.date ? fmtDate(q.p.date) : "date pending"}, {t12(q.p.start)}) to <b>{q.st.swapWith || "a colleague"}</b></p>
              <p className="mt-0.5 text-sm text-on-surface-variant">Reason: {q.st.swapReason || "none given"}</p>
              {!ok && <p className="mt-0.5 text-xs text-warning">{q.wanted ? `${q.wanted.name} is not free at this date and time. Give the duty to another teacher, or decline.` : "This colleague is not in the list of teachers. Give the duty to another teacher, or decline."}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ok && <Button size="sm" disabled={working} onClick={() => void decide(q, q.wanted)}>Approve: give to {q.wanted!.name}</Button>}
              <StaffPicker label={`Give the duty of ${name(q.from)} to another teacher`} text={working ? "Saving…" : "Give to another teacher"} disabled={working || !free.length} options={free} onPick={(id) => void decide(q, staff.find((s) => s.id === id))} />
              <Button size="sm" variant="outline" disabled={working} onClick={() => void decide(q)}>Decline</Button>
            </div>
          </li>;
        })}</ul>
      </section>}
      {picker && (!exam || shownGrade === "all") ? <div className="pb-5"><EmptyState title={exam ? "Choose a grade" : "Choose an exam"} hint={exam ? `The papers of ${exam} for that grade show here.` : "Then choose a grade to assign its invigilators."} /></div>
      : rows.length === 0 ? <div className="pb-5"><EmptyState title="No papers to invigilate" hint="Papers show here once the timetable of the exam is published." /></div> : (
        <div className={groups.length > 1 ? "space-y-5 pb-5" : ""}>{groups.map((g) => <section key={g.title} aria-label={g.title || "Papers"} className={g.title ? "mx-5 overflow-hidden rounded-lg border border-outline-variant/60" : ""}>
          {g.title && <h4 className="flex items-center justify-between gap-3 bg-surface-container px-4 py-2.5 font-semibold">{g.title}<span className="text-xs font-normal text-on-surface-variant">{g.list[0]?.count ?? 0} students · {g.list.length} paper{g.list.length === 1 ? "" : "s"}</span></h4>}
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr><th className="p-3">Paper</th><th className="p-3">Date &amp; time</th><th className="p-3">Invigilators</th><th className="p-3">Report before</th></tr></thead>
          <tbody>{g.list.map((r) => {
            const p = r.p, entries = entriesOf(r), minutes = minutesOf(r, entries), free = freeFor(p), working = busy === r.key, title = titleOf(r);
            return <tr key={r.key} aria-label={title} className="border-t border-outline-variant/50 align-top">
              <td className="p-3"><span className="font-semibold">{p.subject}</span><span className="block text-xs text-on-surface-variant">{gradeName(p.grade)}{r.div ? ` ${r.div.name}` : ""} · {r.count} student{r.count === 1 ? "" : "s"}</span></td>
              <td className="p-3 whitespace-nowrap">{p.date ? fmtDate(p.date) : "Date pending"}<span className="block text-xs text-on-surface-variant">{t12(p.start)} – {t12(paperEnd(p))}</span></td>
              <td className="p-3"><div className="flex flex-wrap items-center gap-1.5">
                {entries.map((e) => {
                  const clash = clashes(e.staffId, p).filter((s) => s.key !== e.key);
                  return <span key={e.key} className="inline-flex items-center gap-1 rounded-full border border-outline-variant/60 bg-surface-container-low py-1 pl-2.5 pr-1 text-sm">
                    {name(e.staffId)}{asked.has(`${p.id}|${e.staffId}`) && <Badge tone="warning">Swap asked</Badge>}{clash.length > 0 && <span title={`Also on ${clash.map((s) => `${s.label} ${t12(s.start)}`).join(", ")}`} className="text-warning"><AlertTriangle size={13} aria-label="Has another paper at this time" /></span>}
                    <button type="button" disabled={working} aria-label={`Remove ${name(e.staffId)} from ${title}`} onClick={() => remove(r, e)} className="grid size-5 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error disabled:opacity-50"><X size={13} /></button>
                  </span>;
                })}
                <StaffPicker label={`Assign an invigilator to ${title}`} disabled={working || !free.length} options={free}
                  text={working ? "Saving…" : !free.length ? "No teacher is free" : entries.length ? "Add another" : "Assign invigilator"} onPick={(id) => void assign(r, id, minutes)} /></div></td>
              <td className="p-3"><Select aria-label={`Report before ${title}`} className="!h-9 w-36" disabled={working || !p.start} value={minutes} onChange={(e) => void setMinutes(r, entries, Number(e.target.value))}>
                {[...new Set([...MINUTES, minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select>
                <span className="mt-1 block text-xs text-on-surface-variant">Report by {t12(reportBy(p, minutes))}</span></td>
            </tr>;
          })}</tbody></table></div></section>)}</div>)}
    </Card>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${on ? "border-secondary bg-secondary text-on-secondary" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-secondary hover:text-secondary"}`}>{children}</button>;
}

/** A dropdown of teachers with a search box: type a part of the name or the department, Enter takes the first match. */
function StaffPicker({ label, text, options, disabled, onPick }: { label: string; text: string; options: StaffRow[]; disabled?: boolean; onPick: (staffId: string) => void }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const close = () => { setAt(null); setQuery(""); };
  useEffect(() => {
    if (!at) return;
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", outside); window.addEventListener("scroll", outside, true); window.addEventListener("resize", close);
    return () => { document.removeEventListener("mousedown", outside); window.removeEventListener("scroll", outside, true); window.removeEventListener("resize", close); };
  }, [at]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = options.filter((s) => words.every((w) => `${s.name} ${s.department ?? ""}`.toLowerCase().includes(w)));
  const pick = (id: string) => { close(); onPick(id); };
  // the list is fixed to the window: the table scrolls sideways and would cut it off
  const open = () => { const r = button.current!.getBoundingClientRect(); setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - 296)), top: r.bottom + 4 + 300 > window.innerHeight && r.top > 304 ? r.top - 304 : r.bottom + 4 }); };
  return <>
    <button ref={button} type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={!!at} disabled={disabled} onClick={() => (at ? close() : open())}
      className="inline-flex h-9 w-52 items-center justify-between gap-2 rounded border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface-variant hover:border-secondary disabled:opacity-60">{text}<ChevronDown size={15} /></button>
    {at && <div ref={box} style={{ left: at.left, top: at.top }} className="fixed z-50 w-72 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-lg" onKeyDown={(e) => { if (e.key === "Escape") { close(); button.current?.focus(); } }}>
      <div className="relative border-b border-outline-variant/60 p-2"><Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-outline" />
        <input autoFocus aria-label="Search teachers" placeholder="Search teachers…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && found[0]) pick(found[0].id); }}
          className="h-9 w-full rounded border border-outline-variant bg-surface-container-lowest pl-8 pr-2 text-sm focus:border-secondary focus:outline-2 focus:outline-secondary/30" /></div>
      <ul role="listbox" aria-label={label} className="max-h-60 overflow-y-auto py-1">
        {found.map((s) => <li key={s.id} role="option" aria-selected={false} aria-label={s.name} tabIndex={0} onClick={() => pick(s.id)} onKeyDown={(e) => { if (e.key === "Enter") pick(s.id); }}
          className="flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-sm hover:bg-surface-container-low focus:bg-surface-container-low focus:outline-none">
          <span>{s.name}</span><span className="shrink-0 text-xs text-on-surface-variant">{s.department}</span></li>)}
        {!found.length && <li className="px-3 py-3 text-sm text-on-surface-variant">No free teacher matches “{query}”.</li>}
      </ul></div>}
  </>;
}
