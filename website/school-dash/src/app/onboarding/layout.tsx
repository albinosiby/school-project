import { ToastProvider } from "@/components/ui";
import { AuthGuard } from "@/components/AuthGuard";
import { OwnerBanner } from "@/components/OwnerBanner";
// Pages in here render only after the sign-in check in the browser (AuthGuard), so the server never renders them and
// Next.js cannot check their instant navigation in dev ("segment was dropped from rendering"). The check is switched
// off for this guarded tree; the layout's own shell (the loading skeleton) is what a navigation shows first.
export const instant = { unstable_disableDevValidation: true as const };

export default function Layout({ children }: { children: React.ReactNode }) { return <AuthGuard><ToastProvider><OwnerBanner />{children}</ToastProvider></AuthGuard>; }
