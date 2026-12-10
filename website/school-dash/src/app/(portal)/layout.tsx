import { Suspense } from "react";
import { AuthGuard } from "@/components/AuthGuard";
import { CollectionGuard } from "@/components/CollectionGuard";
import { PortalShell } from "@/components/portal/PortalShell";
import { LoadingSkeleton, ToastProvider } from "@/components/ui";
import "./portal.css";

/** /me/**: the staff portal (docs/STAFF_PORTAL_CONTRACT.md), for teacher, staff, driver and attendant accounts. */
// Pages in here render only after the sign-in check in the browser (AuthGuard), so the server never renders them and
// Next.js cannot check their instant navigation in dev ("segment was dropped from rendering"). The check is switched
// off for this guarded tree; the layout's own shell (the loading skeleton) is what a navigation shows first.
export const instant = { unstable_disableDevValidation: true as const };

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard role="staff">
      <ToastProvider>
        <Suspense fallback={<LoadingSkeleton variant="page" label="Loading…" className="mx-auto min-h-screen max-w-6xl p-4 sm:p-6" />}>
          <PortalShell><CollectionGuard>{children}</CollectionGuard></PortalShell>
        </Suspense>
      </ToastProvider>
    </AuthGuard>
  );
}
