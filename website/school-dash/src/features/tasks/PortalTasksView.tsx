"use client";
import { ClipboardCheck } from "lucide-react";
import { PortalHeader } from "@/components/portal/kit";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { TasksBoard } from "./TasksBoard";
import { canAssignTasks } from "./tasks";

/** /me/tasks: the principal, vice principal and office administrator assign and follow every task; other non-teaching staff
 * see their own tasks and start / complete them, as in the Edvio Staff app. */
export function PortalTasksView() {
  const { user, staffId, name } = useStaffProfile();
  const manage = canAssignTasks(user);
  return <TasksBoard manage={manage} myStaffId={staffId} actorName={name || "Office"}
    header={(actions) => <PortalHeader title={manage ? "Staff tasks" : "My tasks"} icon={ClipboardCheck} eyebrow="Duties" actions={actions}
      subtitle={manage ? "Assign jobs to non-teaching staff and follow them to done." : "Jobs the office has assigned to you. Start them and mark them done here or in the Edvio Staff app."} />} />;
}
