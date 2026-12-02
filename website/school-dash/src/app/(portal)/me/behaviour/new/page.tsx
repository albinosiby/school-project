"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/ui";
import { NewLogForm } from "@/features/portal/behaviour/NewLogForm";

function NewLog() {
  const p = useSearchParams();
  const classId = p.get("classId") ?? undefined, studentId = p.get("studentId") ?? undefined;
  return <NewLogForm key={`${classId ?? ""}/${studentId ?? ""}`} classId={classId} studentId={studentId} />;
}
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="form" label="Loading…" />}><NewLog /></Suspense>; }
