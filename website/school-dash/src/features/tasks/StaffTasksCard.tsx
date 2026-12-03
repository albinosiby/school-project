"use client";
import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { Badge, Card, LoadingSkeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useCollection, type CollectionFilter } from "@/lib/useCollection";
import { useSchoolClock } from "@/lib/useSchoolClock";
import { dueLabel, isActive, isOverdue, schoolMoment, sortTasks, statusTone, type StaffTask } from "./tasks";

/** A staff member's recent tasks on their profile (Staff & HR → staff details), linking to /tasks?id=. */
export function StaffTasksCard({ staffId, limit = 5 }: { staffId: string; limit?: number }) {
  const filters = useMemo<CollectionFilter[]>(() => [["assigneeStaffId", "==", staffId]], [staffId]);
  const tasks = useCollection<StaffTask>("stf_tasks", !!staffId, filters);
  const clock = useSchoolClock();
  const at = schoolMoment(clock.now, clock.timezone);
  const rows = sortTasks(tasks.rows);
  const open = rows.filter(isActive).length;
  return <Card className="min-w-0 p-5">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="t-label-caps text-on-surface-variant">Tasks{rows.length ? ` · ${open} open` : ""}</h2>
      <Link href="/tasks" className="text-sm font-semibold text-secondary hover:underline">All tasks</Link>
    </div>
    {!tasks.ready && !tasks.error ? <LoadingSkeleton variant="table" label="Loading tasks…" className="text-sm" />
      : !rows.length ? <p className="text-sm text-on-surface-variant">No tasks assigned yet.</p>
      : <ul className="divide-y divide-outline-variant/50">
        {rows.slice(0, limit).map((t) => {
          const late = isOverdue(t, at);
          return <li key={t.id}>
            <Link href={`/tasks?id=${encodeURIComponent(t.id)}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-surface-container-low">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{t.title}</div>
                <div className={cn("t-caption text-outline", late && "font-semibold text-error")}>
                  {late && <AlertTriangle size={11} className="mr-1 inline" aria-hidden />}Due {dueLabel(t)}{t.location ? ` · ${t.location}` : ""}</div>
              </div>
              <Badge tone={statusTone(t.status)}>{t.status}</Badge>
            </Link>
          </li>;
        })}
      </ul>}
  </Card>;
}
