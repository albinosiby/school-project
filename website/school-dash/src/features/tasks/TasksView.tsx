"use client";
import { PageHeader } from "@/components/ui";
import { useAuth } from "@/lib/authContext";
import { TasksBoard } from "./TasksBoard";

/** /tasks (school admin): every staff task, assign / edit / cancel (docs/DATA_CONTRACT.md §18). */
export function TasksView() {
  const { user } = useAuth();
  return <TasksBoard manage actorName={user?.name || user?.organizationName || "School office"}
    header={(actions) => <PageHeader title="Staff Tasks" subtitle="Jobs for the electrician, plumber, housekeeping and other non-teaching staff. They see and update them in the Edvio Staff app." actions={actions} />} />;
}
