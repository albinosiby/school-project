import { LoadingSkeleton } from "@/components/ui";
import { Suspense } from "react";
import { TestDetail } from "@/features/portal/onlineTests/TestDetail";

export const instant = false;

type Props = { params: Promise<{ id: string }> };

async function Test({ params }: Props) {
  const { id } = await params;
  return <TestDetail key={id} id={id} />;
}

export default function Page({ params }: Props) {
  return <Suspense fallback={<LoadingSkeleton variant="details" label="Loading the test…" />}>
    <Test params={params} />
  </Suspense>;
}
