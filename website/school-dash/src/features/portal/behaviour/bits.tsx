// Small shared pieces for the students & parents pages (behaviour, documents, medical slips, meetings, messages, live):
// an empty state with an icon tile, filter chips and the primary link button, in the portal's app-like look.
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconTile, Surface, type PortalTone } from "@/components/portal/kit";

/** an empty / notice state: icon tile, title and hint, optionally inside a white card */
export function EmptyBlock({ icon, title, hint, action, tone = "neutral", card = true, className }: {
  icon: LucideIcon; title: string; hint?: string; action?: React.ReactNode; tone?: PortalTone; card?: boolean; className?: string;
}) {
  const body = <div className={cn("grid place-items-center gap-1.5 px-6 py-12 text-center", !card && className)}>
    <IconTile icon={icon} tone={tone} size={52} />
    <p className="mt-2 font-semibold text-on-surface">{title}</p>
    {hint && <p className="max-w-sm text-sm text-on-surface-variant">{hint}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>;
  return card ? <Surface className={className}>{body}</Surface> : body;
}

/** a rounded filter chip (selected = brand indigo) */
export const chip = (on: boolean) => cn("inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
  on ? "border-secondary bg-secondary text-on-secondary shadow-[0_4px_12px_-6px_rgb(47_79_216/0.6)]" : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-secondary/40 hover:text-on-surface");

/** the primary action look for a Link */
export const primaryLink = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-secondary px-4 text-sm font-semibold text-on-secondary shadow-[0_8px_20px_-10px_rgb(47_79_216/0.8)] transition hover:bg-secondary-container";
/** the outline action look for a Link */
export const outlineLink = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-outline-variant bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface transition hover:bg-surface-container-low";

/** a small uppercase section label */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[10.5px] font-bold uppercase tracking-[0.09em] text-outline", className)}>{children}</p>;
}
