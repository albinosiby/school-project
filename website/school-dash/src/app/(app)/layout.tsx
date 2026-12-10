import { Suspense } from "react";
import { Sidebar } from "@/components/shell/Sidebar";
import { Topbar } from "@/components/shell/Topbar";
import { LoadingSkeleton, ToastProvider } from "@/components/ui";
import { OnboardingGate } from "@/features/onboarding/OnboardingGate";
import { AuthGuard } from "@/components/AuthGuard";
import { OwnerBanner } from "@/components/OwnerBanner";
import { CollectionGuard } from "@/components/CollectionGuard";

// Pages in here render only after the sign-in check in the browser (AuthGuard), so the server never renders them and
// Next.js cannot check their instant navigation in dev ("segment was dropped from rendering"). The check is switched
// off for this guarded tree; the layout's own shell (the loading skeleton) is what a navigation shows first.
export const instant = { unstable_disableDevValidation: true as const };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <ToastProvider>
        <OwnerBanner />
        <Suspense fallback={<LoadingSkeleton variant="page" label="Loading…" className="mx-auto min-h-screen max-w-6xl p-4 sm:p-6" />}>
          <OnboardingGate>
            <div className="flex min-h-screen">
              <Sidebar />
              <div className="flex min-w-0 flex-1 flex-col">
                <Topbar />
                <main className="flex-1 p-4 sm:p-6"><CollectionGuard>{children}</CollectionGuard></main>
              </div>
            </div>
          </OnboardingGate>
        </Suspense>
      </ToastProvider>
    </AuthGuard>
  );
}
