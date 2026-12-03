import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { TasksView } from "@/features/tasks/TasksView";
// Suspense: the detail panel is deep-linked with ?id= (useSearchParams)
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="page" />}><TasksView /></Suspense>; }
