"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSoftParams } from "@/lib/useSoftParams";
import { ArrowLeft, CalendarClock } from "lucide-react";
import { LoadingSkeleton,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Input,
  PageHeader,
  Stat,
  Tabs,
  useToast,
} from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { fmtDate } from "@/lib/format";
import { CollectionGuard } from "@/components/CollectionGuard";
import { consolidated, participates } from "../../../../functions/examOperations";
import { labelToClassId, rosterOf, studentIdOf, subjectTeacherId, type StudentRow } from "./logic";
import { evaluate, type Candidate, type Cycle, type Mark, type Paper } from "./types";
import { cycleState } from "./OperationalOverview";
import { MarksEntryBoard } from "./MarksEntryBoard";
import { ResultsBoard } from "./ResultsBoard";
import type { Teaching } from "./markSave";
import { ExamDuties } from "./ExamDuties";
import { ScheduleManager } from "./ScheduleManager";
import { ClassResultsPanel } from "./ClassResultsPanel";
import { SheetBoard } from "./SheetBoard";
import { legacySubmission, type Sheet } from "./sheets";
import { examAction, type ExamActivity, type ScheduleHistory, type ReportBatch } from "./examService";
import type { UnlockRequest } from "./entryLock";

/** badge text for exm_cycles.stage (set by the server actions); the computed cycleState is the fallback */
export const stageLabel: Record<NonNullable<Cycle["stage"]>, string> = {
  setup: "Setup",
  scheduled: "Scheduled",
  entry: "Marks entry open",
  tabulation: "Tabulation",
  published: "Results published",
  closed: "Closed",
};

/** The roll number alone: 1 from "1", "01" or "#8A-01"; 0 when there is none. */
const rollNumber = (c: Candidate) => Number(/(\d+)\s*$/.exec(String(c.roll ?? ""))?.[1] ?? 0);

const sections = [
  { id: "overview", label: "Overview" },
  { id: "participants", label: "Participants" },
  { id: "timetable", label: "Timetable" },
  { id: "invigilation", label: "Invigilation" },
  { id: "marks", label: "Marks Entry" },
  { id: "results", label: "Results" },
  { id: "activity", label: "Activity Log" },
];
export function ExamDetailPage() {
  const { id } = useParams<{ id: string }>(),
    [search, replaceUrl] = useSoftParams();
  const cycles = useCollection<Cycle>("exm_cycles"),
    paperCol = useCollection<Paper>("exm_papers");
  const students = useCollection<StudentRow>("students").rows,
    candidateRows = useCollection<Candidate>("exm_candidates").rows;
  const everyCandidate = rosterOf(candidateRows, students),
    marks = useCollection<Mark>("exm_marks").rows,
    teaching = useCollection<Teaching>("assignments").rows;
  const { date } = useSchoolClock();
  const cycleSheets = useCollection<Sheet>("exm_sheets", true, [["cycleId", "==", id]]).rows.filter((s) => s.cycleId === id);
  const cycle = cycles.rows.find((c) => c.id === id),
    cyclePapers = paperCol.rows.filter((p) => p.cycleId === id);
  // `?grade=…` (from a grade's row on Exams & Results): everything on the page is for that grade only
  const asked = search.get("grade") || "",
    grade = cyclePapers.some((p) => p.grade === asked) ? asked : "";
  const papers = grade ? cyclePapers.filter((p) => p.grade === grade) : cyclePapers;
  const candidates = grade ? everyCandidate.filter((c) => c.grade === grade) : everyCandidate;
  const sheets = grade ? cycleSheets.filter((s) => papers.some((p) => p.id === s.paperId)) : cycleSheets;
  const here = (next: string) => `/exams/${id}?tab=${next}${grade ? `&grade=${encodeURIComponent(grade)}` : ""}`;
  const selected = search.get("tab") || "overview",
    tab = sections.some((s) => s.id === selected) ? selected : "overview";
  const participating = candidates.filter((c) => papers.some((p) => participates(p, c)));
  if (!cycle)
    return (
      <CollectionGuard>
        <Card className="p-6">
          {cycles.ready ? (
            <EmptyState
              title="Examination not found"
              hint="It may have been removed or belong to another school."
              action={
                <Link href="/exams">
                  <Button>Back to exams</Button>
                </Link>
              }
            />
          ) : (
            <LoadingSkeleton variant="details" label="Loading examination…" />
          )}
        </Card>
      </CollectionGuard>
    );
  const overall = consolidated(cycle, papers, candidates, marks);
  return (
    <CollectionGuard>
      <Link href="/exams" className="mb-4 inline-flex items-center gap-2 text-sm text-secondary">
        <ArrowLeft size={15} />
        Exams & Results
      </Link>
      <PageHeader
        title={grade ? `${cycle.title.split(" · ")[0]} · ${/^\d+$/.test(grade) ? `Grade ${grade}` : grade}` : cycle.title}
        subtitle={[cycle.academicYear, cycle.start ? `${fmtDate(cycle.start)}${cycle.end && cycle.end !== cycle.start ? ` – ${fmtDate(cycle.end)}` : ""}` : "Dates pending"].filter(Boolean).join(" · ")}
        actions={
          <Badge tone={cycle.status === "Draft" ? "neutral" : cycle.stage === "published" ? "success" : "brand"}>
            {cycle.stage ? stageLabel[cycle.stage] : cycleState(cycle, papers, date)}
          </Badge>
        }
      />
      <Tabs
        variant="underline"
        items={sections}
        value={tab}
        onChange={(next) => replaceUrl(here(next))}
        className="mb-6"
      />
      <div role="tabpanel" aria-label={sections.find((s) => s.id === tab)?.label}>
        {tab === "overview" && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label="PARTICIPATING STUDENTS"
                value={participating.length}
                sub={`${new Set(participating.map((c) => c.cls)).size} divisions`}
              />
              <Stat
                label="SUBJECTS & PAPERS"
                value={papers.filter((p) => p.scheduleStatus !== "Cancelled").length}
                sub={`${new Set(papers.map((p) => p.subject)).size} subjects`}
              />
              <Stat
                label="TIMETABLE COMPLETION"
                value={`${papers.filter((p) => p.date && p.start && !["Postponed", "Cancelled"].includes(p.scheduleStatus || "")).length}/${papers.length}`}
              />
              <Stat
                label="COMPLETE RESULTS"
                value={`${overall.filter((r) => r.complete).length}/${overall.length}`}
              />
            </div>
            <MarksProgress papers={papers} candidates={candidates} marks={marks} sheets={sheets} />
          </div>
        )}
        {tab === "participants" && (
          <Card>
            <CardHeader
              title="Participating students"
              subtitle={`${participating.length} students · ${cycle.excludedStudentIds?.length || 0} explicitly excluded from this examination`}
            />
            <DataTable
              rows={[...participating].sort((a, b) => a.cls.localeCompare(b.cls, "en", { numeric: true }) || rollNumber(a) - rollNumber(b) || a.name.localeCompare(b.name))}
              searchText={(c) => `${c.name} ${c.grn} ${c.cls} ${rollNumber(c) || ""}`}
              columns={[
                {
                  key: "roll",
                  header: "Roll",
                  render: (c) => (
                    <Link href={`/students/${studentIdOf(c)}`} aria-label={`Roll ${rollNumber(c) || "–"}: open ${c.name}`} className="font-semibold text-secondary hover:underline">
                      {rollNumber(c) || "–"}
                    </Link>
                  ),
                },
                {
                  key: "name",
                  header: "Student",
                  render: (c) => (
                    <Link href={`/students/${studentIdOf(c)}`} className="font-medium hover:text-secondary hover:underline">
                      {c.name}
                    </Link>
                  ),
                },
                { key: "grn", header: "Admission no.", render: (c) => c.grn || "—" },
                { key: "class", header: "Class / division", render: (c) => c.cls },
                {
                  key: "papers",
                  header: "Papers",
                  render: (c) => papers.filter((p) => participates(p, c)).length,
                },
              ]}
            />
          </Card>
        )}
        {tab === "timetable" && <ScheduleManager cycle={cycle} papers={papers} allPapers={paperCol.rows} />}
        {tab === "invigilation" && <ExamDuties cycles={[cycle]} papers={paperCol.rows} defaultCycleId={id} initialGrade={grade || "all"} />}
        {tab === "marks" && (
          <>
            <EntryDeadlineCard cycle={cycle} />
            {sheets.length > 0 && (
              <SheetBoard cycle={cycle} paperIds={grade ? new Set(papers.map((p) => p.id)) : undefined} />
            )}
            <div className={sheets.length ? "mt-5" : undefined}>
              <MarksEntryBoard papers={papers} candidates={candidates} marks={marks} sheets={sheets} teaching={teaching} />
            </div>
          </>
        )}
        {tab === "results" && (
          <>
            <ResultsBoard cycle={cycle} papers={papers} candidates={candidates} marks={marks} sheets={sheets} teaching={teaching}
              scope={grade ? (/^\d+$/.test(grade) ? `Grade ${grade}` : grade) : "All classes"} />
            {sheets.length > 0 && <ClassResultsPanel cycle={cycle} papers={papers} candidates={candidates} marks={marks} />}
          </>
        )}
        {tab === "activity" && <ExamActivityLog cycleId={id} />}
      </div>
    </CollectionGuard>
  );
}

function MarksProgress({ papers, candidates, marks, sheets }: { papers: Paper[]; candidates: Candidate[]; marks: Mark[]; sheets: Sheet[] }) {
  const staff = useCollection<{ id: string; name: string }>("staff").rows;
  const submissions = useCollection<{ id: string; status?: string; submittedAt?: string }>("att_exam_state").rows;
  const assignments = useCollection<{ id: string; classId: string; subject: string; teacherId: string }>(
    "assignments",
  ).rows;
  const rows = papers
    .filter((p) => p.scheduleStatus !== "Cancelled")
    .flatMap((paper) =>
      [...new Set(candidates.filter((c) => participates(paper, c)).map((c) => c.cls))].map((cls) => {
        const roster = candidates.filter((c) => c.cls === cls && participates(paper, c));
        const results = roster.map((c) =>
          evaluate(
            marks.find(
              (m) => m.paperId === paper.id && (m.candId === c.id || m.studentId === studentIdOf(c)),
            ),
            paper.theory,
            paper.internal,
            paper,
          ),
        );
        const classId = roster[0]?.classId || labelToClassId(cls);
        const sheet = sheets.find((s) => s.paperId === paper.id && s.classId === classId);
        const teacherId =
          sheet?.ownerId ||
          paper.evaluatorIds?.[roster[0]?.classId || ""] ||
          subjectTeacherId(assignments, paper.subject, roster[0]?.classId || "");
        return {
          id: paper.id + "__" + cls,
          subject: paper.subject,
          cls,
          total: roster.length,
          entered: results.filter((r) => !["pending", "invalid", "medical"].includes(r.state)).length,
          verified: results.filter((r) => r.state === "verified").length,
          teacher: staff.find((s) => s.id === teacherId)?.name || sheet?.ownerName || "Unassigned",
          submission: legacySubmission(sheet, submissions.find((s) => s.id === `${paper.id}@${classId}`)),
          locked: sheet ? sheet.status !== "NotStarted" && sheet.status !== "InProgress" && sheet.status !== "Returned" : paper.locked || paper.lockedClassIds?.includes(roster[0]?.classId || ""),
          published: (paper.published || []).includes(cls),
        };
      }),
    );
  return (
    <Card className="mt-5">
      <CardHeader
        title="Marks entry progress"
        subtitle="Each paper and division: its teacher, the marks entered and whether its results are published."
      />
      <DataTable
        rows={rows}
        columns={[
          { key: "paper", header: "Paper / division", render: (r) => `${r.subject} · ${r.cls}` },
          { key: "teacher", header: "Examiner", render: (r) => r.teacher },
          {
            key: "entry",
            header: "Entered / to enter",
            render: (r) => `${r.entered} / ${r.total - r.entered}`,
          },
          { key: "submission", header: "Teacher submission", render: (r) => <Badge tone={r.submission.tone}>{r.submission.label}</Badge> },
          {
            key: "published",
            header: "Subject results",
            render: (r) => (
              <Badge tone={r.published ? "success" : "neutral"}>
                {r.published ? "Published" : "Unpublished"}
              </Badge>
            ),
          },
        ]}
      />
    </Card>
  );
}

function ExamActivityLog({ cycleId }: { cycleId: string }) {
  const activities = useCollection<ExamActivity>("exm_activity", true, [["cycleId", "==", cycleId]]).rows;
  const history = useCollection<ScheduleHistory>("exm_schedule_history", true, [
    ["cycleId", "==", cycleId],
  ]).rows;
  const batches = useCollection<ReportBatch>("exm_report_batches", true, [["cycleId", "==", cycleId]]).rows;
  const sources = new Set([
    ...history.map((h) => `exam:schedule:${h.id}`),
    ...batches.map((b) => `exam:reports:${b.id}`),
  ]);
  const jobs = useCollection<{
    id: string;
    source: string;
    status: string;
    accepted: number;
    failed: number;
    attempts: number;
  }>("push_deliveries").rows.filter((j) => sources.has(j.source));
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Activity log"
          subtitle="Server-written history. Records cannot be edited from the application."
        />
        <DataTable
          rows={[...activities].sort((a, b) => b.at.localeCompare(a.at))}
          searchText={(a) => `${a.action} ${a.actorName} ${a.reason || ""}`}
          columns={[
            {
              key: "action",
              header: "Action",
              render: (a) => (
                <span>
                  {a.action}
                  <span className="block text-xs text-outline">{a.reason}</span>
                </span>
              ),
            },
            { key: "by", header: "User", render: (a) => a.actorName || a.actorId },
            { key: "at", header: "Timestamp (UTC)", render: (a) => a.at.slice(0, 19).replace("T", " ") },
            { key: "references", header: "Reference", render: (a) => a.studentId || a.paperId || a.cycleId },
            {
              key: "details",
              header: "Details",
              render: (a) =>
                a.previous || a.next ? (
                  <details>
                    <summary className="cursor-pointer text-secondary">View changes</summary>
                    <pre className="mt-2 max-h-64 max-w-sm overflow-auto text-xs">
                      {JSON.stringify({ previous: a.previous, next: a.next }, null, 2)}
                    </pre>
                  </details>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      </Card>
      <Card>
        <CardHeader
          title="Notification deliveries"
          subtitle="Accepted means Firebase accepted the push request. No devices means the account has no registered app device. In-app feed entries are retained."
        />
        <DataTable
          rows={jobs}
          columns={[
            { key: "source", header: "Source", render: (j) => j.source },
            {
              key: "status",
              header: "Status",
              render: (j) => <Badge tone={j.status === "Failed" ? "danger" : "neutral"}>{j.status}</Badge>,
            },
            { key: "attempts", header: "Attempts", render: (j) => j.attempts },
            {
              key: "accepted",
              header: "Accepted / failed devices",
              render: (j) => `${j.accepted || 0} / ${j.failed || 0}`,
            },
          ]}
        />
      </Card>
    </div>
  );
}

function EntryDeadlineCard({ cycle }: { cycle: Cycle }) {
  const toast = useToast();
  const { date: today } = useSchoolClock();
  const [draft, setDraft] = useState<{ cycleId: string; date: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingUnlocks = useCollection<UnlockRequest>("exm_unlock_requests", true, [["cycleId", "==", cycle.id]]).rows
    .filter((r) => r.cycleId === cycle.id && r.status === "Pending");
  const saved = cycle.entryCloseDate ?? "";
  const date = draft && draft.cycleId === cycle.id ? draft.date : saved;
  const closed = !!saved && today > saved;

  const apply = async (next: string) => {
    setBusy(true);
    try {
      await examAction(cycle.id, "entryDeadline", { date: next });
      setDraft(null);
      toast(next ? `Last date for marks entry set to ${fmtDate(next)}` : "Marks entry last date removed");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save the last date", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-5 flex flex-wrap items-center justify-between gap-4 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-info-container text-secondary"><CalendarClock size={18} /></span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">Last date for marks entry</p>
            {saved && <Badge tone={closed ? "warning" : "brand"}>{closed ? `Closed after ${fmtDate(saved)}` : `Closes ${fmtDate(saved)} · 11:59 PM IST`}</Badge>}
            {pendingUnlocks.length > 0 && (
              <Link href="/approvals" className="text-xs font-semibold text-secondary hover:underline">
                {pendingUnlocks.length} unlock request{pendingUnlocks.length === 1 ? "" : "s"} pending →
              </Link>
            )}
          </div>
          <p className="text-sm text-on-surface-variant">
            After this date, teachers cannot enter or edit marks unless you approve an unlock request in Approvals.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" aria-label="Last date for marks entry" className="w-44" value={date} disabled={busy}
          onChange={(e) => setDraft({ cycleId: cycle.id, date: e.target.value })} />
        <Button size="sm" disabled={busy || !date || date === saved} onClick={() => apply(date)}>
          {busy ? "Saving…" : "Save last date"}
        </Button>
        {saved && <Button size="sm" variant="ghost" disabled={busy} onClick={() => apply("")}>Clear</Button>}
      </div>
    </Card>
  );
}
