import { LoadingSkeleton } from "@/components/ui";
import { Suspense } from "react";
import { PlanForm } from "@/features/portal/plans/PlanForm";

export const instant = false;

type Props = { params: Promise<{ id: string }> };

async function EditPlan({ params }: Props) {
  const { id } = await params;
  return <PlanForm key={id} editId={id} />;
}

export default function Page({ params }: Props) {
  return <Suspense fallback={<LoadingSkeleton variant="form" label="Loading…" />}>
    <EditPlan params={params} />
  </Suspense>;
}
