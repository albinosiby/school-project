import { LoadingSkeleton } from "@/components/ui";
import { Suspense } from "react";
import { TestForm } from "@/features/portal/onlineTests/TestForm";

export const instant = false;

type Props = { params: Promise<{ id: string }> };

async function EditTest({ params }: Props) {
  const { id } = await params;
  return <TestForm key={id} editId={id} />;
}

export default function Page({ params }: Props) {
  return <Suspense fallback={<LoadingSkeleton variant="form" label="Loading…" />}>
    <EditTest params={params} />
  </Suspense>;
}
