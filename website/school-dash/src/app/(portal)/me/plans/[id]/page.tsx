import { LoadingSkeleton } from "@/components/ui";
import { Suspense } from "react";
import { PlanDetail } from "@/features/portal/plans/PlanDetail";

export const instant = false;

type Props = { params: Promise<{ id: string }> };

async function Plan({ params }: Props) {
  const { id } = await params;
  return <PlanDetail key={id} id={id} />;
}

export default function Page({ params }: Props) {
  return <Suspense fallback={<LoadingSkeleton variant="details" label="Loading the lesson plan…" />}>
    <Plan params={params} />
  </Suspense>;
}
