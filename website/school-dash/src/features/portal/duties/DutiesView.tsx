"use client";
// Staff portal › Exam duties: the teacher's invigilation duties (exm_duties where staffId == staffId, plus papers she is
// chief invigilator of), the candidates of each paper's classes with present / absent ticks kept in the private
// ed_cand_state overlay and the duty checklist / final-list submission in ed_duty_state, exactly as the teacher app's
// ExamDutiesAdapter / ExamCandidatesAdapter store them.
import { useState } from "react";
import {
  AlarmClock, ArrowLeft, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, Clock, DoorOpen, History, ListChecks, ShieldCheck, UserCheck, UserX, Users,
  type LucideIcon,
} from "lucide-react";
import { IconTile, Panel, PortalHeader, PortalTabs, StatTile, Surface } from "@/components/portal/kit";
import { Badge, Button, Checkbox, Select, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import type { Candidate, Cycle, Paper } from "@/features/exams/types";
import {
  DUTY_CHECKLIST, candStateDoc, dutyStateDoc, emptyCandState, emptyDutyState, myDuties, overlayId, paperCandidates, today,
  type CandState, type DutyDoc, type DutyRow, type DutyState,
} from "../exams";

type DutyStateRow = DutyState & { id: string; dutyId: string };
type CandStateRow = CandState & { id: string; dutyId: string; candId: string };

function Empty({ icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return <div className="grid place-items-center gap-1.5 py-10 text-center">
    <IconTile icon={icon} tone="neutral" size={48} />
    <p className="mt-2 font-semibold">{title}</p>
    {hint && <p className="max-w-sm text-sm text-on-surface-variant">{hint}</p>}
  </div>;
}

function Fact({ icon: Icon, label, children, wide }: { icon: LucideIcon; label: string; children: React.ReactNode; wide?: boolean }) {
  return <div className={cn("min-w-0 rounded-md bg-surface-container-low px-3 py-2", wide && "col-span-2")}>
    <dt className="flex items-center gap-1.5 text-[11px] font-medium text-on-surface-variant"><Icon size={12} className="shrink-0 text-secondary" aria-hidden />{label}</dt>
    <dd className="mt-0.5 truncate text-sm font-semibold">{children}</dd>
  </div>;
}

export function DutiesView() {
  const { staffId, teaching } = useStaffProfile();
  const duties = useCollection<DutyDoc>("exm_duties", teaching, [["staffId", "==", staffId]]);
  const papers = useCollection<Paper>("exm_papers", teaching);
  const cycles = useCollection<Cycle>("exm_cycles", teaching);
  const dutyStates = useCollection<DutyStateRow>("ed_duty_state", teaching, [["teacherId", "==", staffId]]);
  const [tab, setTab] = useState<"upcoming" | "completed">("upcoming");
  const [openId, setOpenId] = useState<string | null>(null);
  if (!teaching) return <Surface className="p-6"><Empty icon={ClipboardCheck} title="Only teachers have exam duties" hint="Invigilation duties are allotted to teaching staff by the exam office." /></Surface>;

  const rows = myDuties(duties.rows, papers.rows, cycles.rows, staffId, today());
  const open = openId ? rows.find((d) => d.id === openId) : undefined;
  if (open) return <DutyHall duty={open} paper={papers.rows.find((p) => p.id === open.paperId)} state={dutyStates.rows.find((s) => s.id === overlayId(open.id, staffId))} onBack={() => setOpenId(null)} />;

  const shown = rows.filter((d) => d.status === tab);
  const counts = { upcoming: rows.filter((d) => d.status === "upcoming").length, completed: rows.filter((d) => d.status === "completed").length };
  const submittedCount = rows.filter((d) => dutyStates.rows.find((s) => s.id === overlayId(d.id, staffId))?.submitted).length;
  const chiefCount = rows.filter((d) => d.chief).length;
  return <div className="space-y-6">
    <PortalHeader title="Exam duties" icon={ClipboardCheck} eyebrow="Duties" subtitle="Your invigilation duties. Open a hall to take the candidates' attendance and submit the final list." />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label="Upcoming duties" value={counts.upcoming} icon={CalendarDays} tone="brand" />
      <StatTile label="Past duties" value={counts.completed} icon={History} tone="neutral" />
      <StatTile label="As chief" value={chiefCount} icon={ShieldCheck} tone="purple" />
      <StatTile label="Lists submitted" value={submittedCount} icon={CheckCircle2} tone="success" />
    </div>
    <PortalTabs label="Duties" items={[{ id: "upcoming", label: "Upcoming", icon: CalendarDays, count: counts.upcoming }, { id: "completed", label: "Past", icon: History, count: counts.completed }]} value={tab} onChange={setTab} />
    {!duties.ready ? <p className="text-on-surface-variant">Loading…</p>
      : !shown.length ? <Surface className="p-6"><Empty icon={ClipboardList} title={tab === "upcoming" ? "No upcoming duties" : "No past duties"} hint="Duties allotted by the exam office appear here." /></Surface>
      : <div className="grid gap-4 md:grid-cols-2">
        {shown.map((d) => {
          const submitted = dutyStates.rows.find((s) => s.id === overlayId(d.id, staffId))?.submitted;
          return <Surface key={d.id} className="flex flex-col p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <IconTile icon={d.chief ? ShieldCheck : ClipboardCheck} tone={d.chief ? "purple" : tab === "upcoming" ? "brand" : "neutral"} size={40} />
              <div className="min-w-0 flex-1">
                <p className="font-bold leading-snug">{d.subject}{d.grade ? ` — Class ${d.grade}` : ""}</p>
                <p className="truncate text-xs text-on-surface-variant">{[d.cycle, d.code, d.note].filter(Boolean).join(" • ")}</p>
              </div>
              <Badge tone={d.chief ? "brand" : "neutral"}>{d.role}</Badge>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2">
              <Fact icon={CalendarDays} label="Date">{d.date || "TBD"}</Fact>
              <Fact icon={Clock} label="Time">{d.start} – {d.end}</Fact>
              <Fact icon={DoorOpen} label="Hall">{d.hall || "—"}</Fact>
              <Fact icon={Users} label="Classes">{d.classLabels.length ? d.classLabels.join(", ") : d.grade ? `All of grade ${d.grade}` : "—"}</Fact>
              <Fact icon={AlarmClock} label="Report by" wide>{d.report} · {d.control}</Fact>
            </dl>
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-outline-variant/60 pt-3">
              {submitted ? <Badge tone="success"><CheckCircle2 size={12} />Attendance submitted</Badge> : <span className="text-xs text-outline">Attendance not submitted</span>}
              <Button size="sm" aria-label={`Open hall for ${d.subject}`} onClick={() => setOpenId(d.id)}><DoorOpen size={14} />Open hall</Button>
            </div>
          </Surface>;
        })}
      </div>}
  </div>;
}

function DutyHall({ duty, paper, state, onBack }: { duty: DutyRow; paper?: Paper; state?: DutyStateRow; onBack: () => void }) {
  const toast = useToast();
  const { staffId } = useStaffProfile();
  const candidates = useCollection<Candidate>("exm_candidates");
  const dutyStates = useCollection<DutyStateRow>("ed_duty_state", true, [["teacherId", "==", staffId]]);
  const candStates = useCollection<CandStateRow>("ed_cand_state", true, [["teacherId", "==", staffId]]);
  const hall = paperCandidates(paper, candidates.rows);
  const dutyState: DutyState = { ...emptyDutyState(), ...(state ?? {}) };
  const stateOf = (candId: string): CandState => ({ ...emptyCandState(), ...(candStates.rows.find((s) => s.id === overlayId(`${duty.id}__${candId}`, staffId)) ?? {}) });
  const present = hall.filter((c) => stateOf(c.id).status !== "absent").length;

  const writeDuty = async (patch: Partial<DutyState>) => {
    try { await dutyStates.create({ id: overlayId(duty.id, staffId), ...dutyStateDoc(duty.id, { ...dutyState, ...patch }), teacherId: staffId } as DutyStateRow & { teacherId: string }); }
    catch (error) { toast(error instanceof Error && error.message ? error.message : "Could not save", "error"); }
  };
  const mark = async (c: Candidate, status: CandState["status"]) => {
    const id = `${duty.id}__${c.id}`;
    try {
      await candStates.create({ id: overlayId(id, staffId), ...candStateDoc(duty.id, c.id, { ...stateOf(c.id), status }), teacherId: staffId } as CandStateRow & { teacherId: string });
      toast(`${c.name} marked ${status}`);
    } catch (error) { toast(error instanceof Error && error.message ? error.message : "Could not save", "error"); }
  };
  const submit = async () => { await writeDuty({ submitted: true }); toast("Final attendance list submitted"); };

  return <div className="space-y-6">
    <div>
      <button type="button" onClick={onBack} className="group mb-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full py-1 pr-3 text-sm font-semibold text-on-surface-variant transition-colors hover:text-secondary">
        <span className="grid size-7 place-items-center rounded-full border border-outline-variant bg-surface-container-lowest transition-colors group-hover:border-secondary/40"><ArrowLeft size={15} /></span>All duties
      </button>
      <PortalHeader className="mb-0" title={`${duty.subject}${duty.grade ? ` — Class ${duty.grade}` : ""}`} icon={DoorOpen} eyebrow="Exam hall"
        subtitle={`${duty.date || "Date TBD"} · ${duty.start} – ${duty.end} · ${duty.hall || "Hall TBD"} · ${duty.role}`}
        actions={dutyState.submitted ? <Badge tone="success" className="px-3 py-1.5"><CheckCircle2 size={14} />Attendance submitted</Badge>
          : <Button onClick={submit} disabled={!hall.length} className="max-sm:w-full"><ListChecks size={16} />Submit final attendance</Button>} />
    </div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label="Candidates" value={hall.length} icon={Users} tone="brand" />
      <StatTile label="Present" value={present} icon={UserCheck} tone="success" />
      <StatTile label="Absent" value={hall.length - present} icon={UserX} tone={hall.length - present ? "danger" : "neutral"} />
      <StatTile label="Checklist" value={`${dutyState.checked.length}/${DUTY_CHECKLIST.length}`} icon={ListChecks} tone="purple" />
    </div>
    <div className="grid gap-5 lg:grid-cols-3">
      <Panel title="Invigilation checklist" icon={ListChecks} tone="purple" className="h-fit">
        <ul className="space-y-2 text-sm">
          {DUTY_CHECKLIST.map((item, index) => {
            const on = dutyState.checked.includes(index);
            return <li key={item}>
              <label className={cn("flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 transition-colors", on ? "border-success/30 bg-success-container/50" : "border-outline-variant/80 hover:bg-surface-container-low")}>
                <Checkbox aria-label={item} checked={on} className="mt-0.5"
                  onChange={(e) => writeDuty({ checked: e.target.checked ? [...new Set([...dutyState.checked, index])].sort((a, b) => a - b) : dutyState.checked.filter((i) => i !== index) })} />
                <span className={cn(on && "text-on-surface-variant line-through decoration-outline")}>{item}</span>
              </label>
            </li>;
          })}
        </ul>
      </Panel>
      <Panel title="Candidates" icon={Users} subtitle={`${present} present · ${hall.length - present} absent of ${hall.length}`} className="lg:col-span-2" bodyClassName="px-0 pb-2">
        {!hall.length ? <Empty icon={Users} title="No candidates listed" hint="Candidates appear once the exam office has generated the candidate list for this paper." />
          : <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left text-sm">
              <thead><tr className="border-y border-outline-variant/60 bg-surface-container-low text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">
                <th className="px-5 py-2.5">Desk</th><th className="px-4 py-2.5">Candidate</th><th className="px-4 py-2.5">Class</th><th className="px-5 py-2.5">Attendance</th>
              </tr></thead>
              <tbody>{hall.map((c, n) => {
                const s = stateOf(c.id);
                const absent = s.status === "absent";
                return <tr key={c.id} className={cn("border-b border-outline-variant/40 last:border-b-0", absent && "bg-error-container/30")}>
                  <td className="px-5 py-2.5"><span className={cn("inline-grid h-7 place-items-center rounded-md px-2 font-mono text-xs font-semibold", absent ? "bg-error-container text-on-error-container" : "bg-info-container text-secondary")}>D-{String(n + 1).padStart(2, "0")}</span></td>
                  <td className="px-4 py-2.5"><div className="font-semibold">{c.name}</div><div className="text-xs text-outline">{[c.roll, c.grn && `GRN ${c.grn}`].filter(Boolean).join(" · ")}</div></td>
                  <td className="px-4 py-2.5 text-on-surface-variant">{c.cls || `${c.grade}-${c.section}`}</td>
                  <td className="px-5 py-2.5"><Select aria-label={`Attendance for ${c.name}`} value={s.status} disabled={dutyState.submitted} className="w-32" onChange={(e) => mark(c, e.target.value as CandState["status"])}>
                    <option value="present">Present</option><option value="absent">Absent</option></Select></td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
      </Panel>
    </div>
  </div>;
}
