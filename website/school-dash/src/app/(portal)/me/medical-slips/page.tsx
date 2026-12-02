"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/ui";
import { MedicalSlipsView } from "@/features/portal/medical/MedicalSlipsView";

function MedicalSlips() {
  const p = useSearchParams();
  const classId = p.get("classId") ?? p.get("class") ?? undefined, studentId = p.get("studentId") ?? p.get("student") ?? undefined;
  return <MedicalSlipsView key={`${classId ?? ""}/${studentId ?? ""}`} classId={classId} studentId={studentId} />;
}
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="table" label="Loading…" />}><MedicalSlips /></Suspense>; }
