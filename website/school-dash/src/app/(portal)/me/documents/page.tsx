"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/ui";
import { DocumentsView } from "@/features/portal/documents/DocumentsView";

function Documents() {
  const p = useSearchParams();
  const classId = p.get("classId") ?? undefined, studentId = p.get("studentId") ?? undefined;
  return <DocumentsView key={`${classId ?? ""}/${studentId ?? ""}`} classId={classId} studentId={studentId} />;
}
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="table" label="Loading…" />}><Documents /></Suspense>; }
