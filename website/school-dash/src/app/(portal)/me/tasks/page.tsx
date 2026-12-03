import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PortalTasksView } from "@/features/tasks/PortalTasksView";
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="page" />}><PortalTasksView /></Suspense>; }
