// The staff portal's building blocks, modelled on the teacher app's design system (lib/design_system/components):
// page header, gradient hero, panels, stat tiles, icon tiles and list rows. Colours come from the .portal-theme tokens.
import Link from "next/link";
import { ArrowLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

/** the app's Tone (app_tone.dart): a foreground / soft background pair */
export type PortalTone = "brand" | "success" | "warning" | "danger" | "neutral" | "purple";
export const TONE: Record<PortalTone, { fg: string; bg: string; ring: string; solid: string }> = {
  brand: { fg: "text-secondary", bg: "bg-info-container", ring: "ring-secondary/15", solid: "bg-secondary" },
  success: { fg: "text-success", bg: "bg-success-container", ring: "ring-success/15", solid: "bg-success" },
  warning: { fg: "text-warning", bg: "bg-warning-container", ring: "ring-warning/15", solid: "bg-warning" },
  danger: { fg: "text-error", bg: "bg-error-container", ring: "ring-error/15", solid: "bg-error" },
  neutral: { fg: "text-on-surface-variant", bg: "bg-surface-container", ring: "ring-outline/15", solid: "bg-outline" },
  purple: { fg: "text-[#7C3AED]", bg: "bg-[#EDE9FE]", ring: "ring-[#7C3AED]/15", solid: "bg-[#7C3AED]" },
};

/** a rounded square holding an icon (app_icon_tile.dart) */
export function IconTile({ icon: Icon, tone = "brand", size = 40, className }: { icon: LucideIcon; tone?: PortalTone; size?: number; className?: string }) {
  return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-[30%]", TONE[tone].bg, TONE[tone].fg, className)} style={{ width: size, height: size }}>
    <Icon size={Math.round(size * 0.5)} strokeWidth={2.1} />
  </span>;
}

/** the page title block: optional back link, icon tile, title, subtitle and actions */
export function PortalHeader({ title, subtitle, eyebrow, icon, tone = "brand", actions, back, className }: {
  title: React.ReactNode; subtitle?: React.ReactNode; eyebrow?: React.ReactNode; icon?: LucideIcon; tone?: PortalTone; actions?: React.ReactNode;
  back?: { href: string; label: string }; className?: string;
}) {
  return <header className={cn("mb-6", className)}>
    {back && <BackLink href={back.href}>{back.label}</BackLink>}
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3.5">
        {icon && <IconTile icon={icon} tone={tone} size={48} className="hidden shadow-sm sm:grid" />}
        <div className="min-w-0">
          {eyebrow && <p className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-secondary">{eyebrow}</p>}
          <h1 className="t-headline-lg">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-on-surface-variant">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto [&>select]:min-w-0 sm:[&>select]:w-44">{actions}</div>}
    </div>
  </header>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="group mb-3 inline-flex items-center gap-1.5 rounded-full py-1 pr-3 text-sm font-semibold text-on-surface-variant transition-colors hover:text-secondary">
    <span className="grid size-7 place-items-center rounded-full border border-outline-variant bg-surface-container-lowest transition-colors group-hover:border-secondary/40"><ArrowLeft size={15} /></span>{children}
  </Link>;
}

/** the brand gradient card (the app's hero / class-teacher card) */
export function Hero({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cn("relative isolate overflow-hidden rounded-xl bg-linear-to-br from-[#3B5BEA] via-secondary to-[#1B2F8F] p-5 text-white shadow-[0_18px_40px_-18px_rgb(47_79_216/0.65)] sm:p-6", className)}>
    <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 -z-10 size-64 rounded-full bg-white/10" />
    <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/4 -z-10 size-56 rounded-full bg-white/[0.06]" />
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_85%_110%,rgb(255_255_255/0.12),transparent_45%)]" />
    {children}
  </div>;
}

/** a figure on the hero; `warn` tints it amber */
export function HeroStat({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return <div className="min-w-0 rounded-lg bg-white/12 px-3.5 py-2.5 ring-1 ring-white/15 backdrop-blur-sm">
    <p className="truncate text-[11px] font-medium text-white/75">{label}</p>
    <p className={cn("truncate text-xl font-bold tabular-nums", warn ? "text-[#FDE68A]" : "text-white")}>{value}</p>
  </div>;
}

/** a white card */
export function Surface({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cn("rounded-lg border border-outline-variant/80 bg-surface-container-lowest shadow-card", className)} />;
}

/** a titled card (the app's section card): header with optional icon and actions, then the body */
export function Panel({ title, subtitle, icon, tone = "brand", actions, children, className, bodyClassName, ...p }: {
  title: React.ReactNode; subtitle?: React.ReactNode; icon?: LucideIcon; tone?: PortalTone; actions?: React.ReactNode; bodyClassName?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "title">) {
  return <section aria-label={typeof title === "string" ? title : undefined} {...p} className={cn("min-w-0 rounded-lg border border-outline-variant/80 bg-surface-container-lowest shadow-card", className)}>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon && <IconTile icon={icon} tone={tone} size={34} />}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-bold leading-6 text-on-surface">{title}</h2>
          {subtitle && <p className="truncate text-xs text-on-surface-variant">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
    <div className={cn("px-5 pb-5", bodyClassName)}>{children}</div>
  </section>;
}

/** a small "See all →" link for panel headers */
export function PanelLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return <Link href={href} className={cn("inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-xs font-semibold text-secondary transition-colors hover:bg-info-container", className)}>{children}<ChevronRight size={14} /></Link>;
}

/** a KPI tile (app_stat_tile.dart): icon tile, figure, label and an optional note */
export function StatTile({ label, value, sub, icon, tone = "brand", href, className, valueClassName }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: LucideIcon; tone?: PortalTone; href?: string; className?: string; valueClassName?: string;
}) {
  const body = <div className={cn("flex h-full flex-col rounded-lg border border-outline-variant/80 bg-surface-container-lowest p-4 shadow-card transition", href && "hover:-translate-y-0.5 hover:border-secondary/30 hover:shadow-[0_12px_28px_-14px_rgb(15_23_42/0.22)]", className)}>
    <div className="flex items-start justify-between gap-2">
      {icon ? <IconTile icon={icon} tone={tone} size={36} /> : <span className="text-xs font-medium text-on-surface-variant">{label}</span>}
      {href && <ChevronRight size={16} className="text-outline" />}
    </div>
    <p className={cn("mt-3 text-[26px] font-extrabold leading-8 tabular-nums tracking-tight text-on-surface", valueClassName)}>{value}</p>
    {icon && <p className="text-xs font-medium text-on-surface-variant">{label}</p>}
    {sub && <div className="mt-1 text-xs text-on-surface-variant">{sub}</div>}
  </div>;
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

/** a tappable row: icon tile, title, sub line and a trailing element */
export function RowLink({ href, icon, tone = "brand", title, sub, trailing, className }: {
  href: string; icon?: LucideIcon; tone?: PortalTone; title: React.ReactNode; sub?: React.ReactNode; trailing?: React.ReactNode; className?: string;
}) {
  return <Link href={href} className={cn("flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-surface-container-low", className)}>
    {icon && <IconTile icon={icon} tone={tone} size={36} />}
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-on-surface">{title}</span>{sub && <span className="block truncate text-xs text-on-surface-variant">{sub}</span>}</span>
    {trailing ?? <ChevronRight size={16} className="shrink-0 text-outline" />}
  </Link>;
}

/** a soft inline message box (success / warning / info strips) */
export function Callout({ tone = "brand", icon: Icon, title, children, action, className }: { tone?: PortalTone; icon?: LucideIcon; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return <div className={cn("flex items-center gap-3 rounded-md px-3.5 py-3 text-sm", TONE[tone].bg, className)}>
    {Icon && <Icon size={20} className={cn("shrink-0", TONE[tone].fg)} />}
    <div className="min-w-0 flex-1">{title && <p className={cn("font-semibold", TONE[tone].fg)}>{title}</p>}{children && <div className="text-on-surface-variant">{children}</div>}</div>
    {action}
  </div>;
}

/** a ring meter (app_stat_ring.dart): a percentage around a circle */
export function Ring({ value, size = 84, stroke = 8, tone = "brand", label, children, onDark }: { value: number | null; size?: number; stroke?: number; tone?: PortalTone; label?: string; children?: React.ReactNode; onDark?: boolean }) {
  const r = (size - stroke) / 2, len = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value ?? 0));
  const color = onDark ? "#FFFFFF" : { brand: "#2F4FD8", success: "#10B981", warning: "#F59E0B", danger: "#BA1A1A", neutral: "#94A3B8", purple: "#7C3AED" }[tone];
  return <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
    <svg width={size} height={size} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "rgb(255 255 255 / 0.2)" : "#E2E8F0"} strokeWidth={stroke} />
      {value != null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - v / 100)} />}
    </svg>
    <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
  </div>;
}

/** the app's segmented tab bar (app_segmented.dart): a soft track with the selected tab raised */
export function PortalTabs<T extends string>({ items, value, onChange, className, label }: {
  items: { id: T; label: string; icon?: LucideIcon; count?: number }[]; value: T; onChange: (id: T) => void; className?: string; label?: string;
}) {
  return <div role="tablist" aria-label={label} className={cn("flex w-full gap-1 overflow-x-auto rounded-[14px] border border-outline-variant/80 bg-surface-container p-1 [scrollbar-width:none] sm:w-fit [&::-webkit-scrollbar]:hidden", className)}>
    {items.map(({ id, label: text, icon: Icon, count }) => {
      const on = id === value;
      return <button key={id} type="button" role="tab" aria-selected={on} onClick={() => onChange(id)}
        className={cn("inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-sm font-semibold transition-all max-sm:flex-1",
          on ? "bg-surface-container-lowest text-secondary shadow-[0_1px_3px_rgb(15_23_42/0.12)]" : "text-on-surface-variant hover:text-on-surface")}>
        {Icon && <Icon size={15} aria-hidden />}{text}{count !== undefined && <span className={cn("rounded-full px-1.5 text-[11px]", on ? "bg-info-container" : "bg-surface-container-high")}>{count}</span>}
      </button>;
    })}
  </div>;
}
