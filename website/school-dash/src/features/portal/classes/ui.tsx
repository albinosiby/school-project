// Small building blocks shared by the class pages (gradient hero, KPI tiles, section cards, status pills).
import Link from "next/link";
import { Badge, EmptyState, type Tone } from "@/components/ui";
import { BackLink } from "@/components/portal/kit";
import { cn } from "@/lib/cn";
import { CODE_LABEL, type Code } from "./logic";

export { BackLink, Hero, HeroStat } from "@/components/portal/kit";

/** a white KPI card: label, figure, optional sub line and icon */
export function Kpi({ label, value, sub, tone = "neutral", icon }: { label: string; value: string; sub?: string; tone?: "neutral" | "good" | "bad"; icon?: React.ReactNode }) {
  return <div className="rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card">
    <div className="flex items-start justify-between gap-2 text-xs font-medium text-on-surface-variant"><span>{label}</span>{icon && <span className={cn("grid size-8 place-items-center rounded-[30%]", tone === "good" ? "bg-success-container text-success" : tone === "bad" ? "bg-error-container text-error" : "bg-info-container text-secondary")}>{icon}</span>}</div>
    <p className={cn("mt-2 text-[26px] font-extrabold leading-8 tabular-nums tracking-tight", tone === "good" && "text-success", tone === "bad" && "text-error")}>{value}</p>
    {sub && <p className="mt-0.5 truncate text-xs text-on-surface-variant">{sub}</p>}
  </div>;
}

/** a titled card section */
export function Section({ title, subtitle, actions, children, className, ...p }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, "title">) {
  return <section role="region" aria-label={typeof title === "string" ? title : undefined} {...p} className={cn("min-w-0 rounded-lg border border-outline-variant/80 bg-surface-container-lowest shadow-card", className)}>
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
      <div className="min-w-0"><h3 className="text-[15px] font-bold leading-6">{title}</h3>{subtitle && <p className="text-xs text-on-surface-variant">{subtitle}</p>}</div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
    <div className="px-5 pb-5">{children}</div>
  </section>;
}

/** a full-page message (not one of your classes, student not found, class teacher only…) */
export function Notice({ title, hint, back }: { title: string; hint?: string; back?: { href: string; label: string } }) {
  return <div>
    {back && <BackLink href={back.href}>{back.label}</BackLink>}
    <div className="rounded-lg border border-outline-variant/80 bg-surface-container-lowest shadow-card"><EmptyState title={title} hint={hint} /></div>
  </div>;
}

export const CODE_TONE: Record<Code, Tone> = { P: "success", A: "danger", L: "warning", E: "info" };
/** a register mark as a pill ("Not marked" when null) */
export const MarkBadge = ({ code }: { code: Code | null }) => <Badge tone={code ? CODE_TONE[code] : "neutral"}>{code ? CODE_LABEL[code] : "Not marked"}</Badge>;

/** dot colour of a period mark in the attendance calendar */
export const DOT: Record<Code | "none", string> = { P: "bg-success", A: "bg-error", L: "bg-warning", E: "bg-secondary-container", none: "bg-outline-variant" };

/** a value that may be missing: "—" in muted text */
export const orDash = (v: string) => v || "—";

const LINK_VARIANTS = {
  primary: "bg-secondary text-on-secondary hover:bg-secondary-container shadow-[0_8px_18px_-10px_rgb(47_79_216/0.9)]",
  outline: "border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low",
};
/** a link that looks like a kit Button (an <a>, so no button nested in a link) */
export function ButtonLink({ href, variant = "outline", size = "md", className, children }: { href: string; variant?: keyof typeof LINK_VARIANTS; size?: "sm" | "md"; className?: string; children: React.ReactNode }) {
  return <Link href={href} className={cn("inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary",
    size === "sm" ? "h-8 px-3 text-xs gap-1.5" : "h-10 px-4 text-sm", LINK_VARIANTS[variant], className)}>{children}</Link>;
}
