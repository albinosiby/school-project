"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/ui";
import { BehaviourView } from "@/features/portal/behaviour/BehaviourView";

// ?classId= / ?studentId= are read on the client so the page stays static
function Behaviour() {
  const p = useSearchParams();
  const classId = p.get("classId") ?? undefined, studentId = p.get("studentId") ?? undefined;
  return <BehaviourView key={`${classId ?? ""}/${studentId ?? ""}`} classId={classId} studentId={studentId} />;
}
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="table" label="Loading…" />}><Behaviour /></Suspense>; }
