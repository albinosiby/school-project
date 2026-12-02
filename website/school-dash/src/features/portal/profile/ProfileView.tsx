"use client";
// My profile (contract §2 /me/profile): the own `staff` record (read-only; the office keeps it) and the login details.
import { useState } from "react";
import { BadgeCheck, BookOpen, Briefcase, Building2, Fingerprint, KeyRound, LogOut, Mail, Phone, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { IconTile, Panel, PortalHeader, Surface, type PortalTone } from "@/components/portal/kit";
import { Avatar, Badge, Button, EmptyState } from "@/components/ui";
import { useAuth } from "@/lib/authContext";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";

const ROLE_LABEL: Record<string, string> = { teacher: "Teaching staff", staff: "Staff", driver: "Bus driver", attendant: "Bus attendant" };

function InfoRow({ icon, tone = "brand", label, children, mono }: { icon: LucideIcon; tone?: PortalTone; label: string; children: React.ReactNode; mono?: boolean }) {
  return <div className="flex min-w-0 items-center gap-3 rounded-md px-1 py-2">
    <IconTile icon={icon} tone={tone} size={36} />
    <div className="min-w-0 flex-1">
      <dt className="text-xs font-medium text-on-surface-variant">{label}</dt>
      <dd className={mono ? "truncate font-mono text-sm font-semibold" : "break-words text-sm font-semibold"}>{children}</dd>
    </div>
  </div>;
}

export function ProfileView() {
  const { user, logout } = useAuth();
  const { staffId, record, name, designation, ready } = useStaffProfile();
  const [busy, setBusy] = useState(false);
  const signOut = async () => { setBusy(true); try { await logout(); } finally { setBusy(false); } };

  if (!ready) return <p className="text-on-surface-variant">Loading…</p>;
  const rows: [string, string | undefined, LucideIcon, PortalTone][] = [
    ["Employee ID", record?.empId, BadgeCheck, "brand"], ["Designation", designation, Briefcase, "purple"], ["Department", record?.department, Building2, "warning"],
    ["Phone", record?.phone, Phone, "success"], ["Email", record?.email, Mail, "brand"],
    ["Subjects", record?.subjectNames?.length ? record.subjectNames.join(", ") : record?.subjects, BookOpen, "purple"],
  ];
  const shown = rows.filter(([, v]) => !!v);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PortalHeader title="My profile" icon={UserRound} tone="purple" eyebrow="My account" subtitle="Your staff record as the office keeps it. Ask the office to change anything here." />

      {!record ? <Surface className="p-6"><div className="grid place-items-center pt-6"><IconTile icon={UserRound} tone="neutral" size={48} /></div>
        <EmptyState title="No staff record" hint={staffId ? "Your staff record could not be found. Contact your school administrator." : "Your login is not linked to a staff record."} /></Surface> : (
        <section aria-label="Profile summary" className="overflow-hidden rounded-xl border border-outline-variant/80 bg-surface-container-lowest shadow-card">
          <div aria-hidden className="relative h-24 bg-linear-to-br from-[#3B5BEA] via-secondary to-[#1B2F8F] sm:h-28">
            <div className="absolute -top-16 right-10 size-44 rounded-full bg-white/10" /><div className="absolute -bottom-20 left-1/3 size-40 rounded-full bg-white/[0.06]" />
          </div>
          <div className="relative px-5 pb-5 sm:px-6">
            <div className="flex flex-wrap items-end gap-4">
              <span className="relative z-10 -mt-11 rounded-full bg-surface-container-lowest p-1 shadow-card sm:-mt-12">
                {record.photoUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={record.photoUrl} alt={name} className="size-[88px] rounded-full object-cover" />
                  : <Avatar name={name} size={88} />}
              </span>
              <div className="min-w-0 flex-1 pt-3">
                <p className="truncate text-[22px] font-extrabold tracking-tight sm:text-2xl">{name}</p>
                <p className="text-sm text-on-surface-variant">{designation || "Staff"}{record.department ? ` · ${record.department}` : ""}</p>
              </div>
              {record.status && <Badge tone={record.status === "Active" ? "success" : "neutral"} className="mb-1.5 px-3 py-1"><ShieldCheck size={13} />{record.status}</Badge>}
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        {record && <Panel title="Staff record" icon={Briefcase} subtitle="Kept by the school office" className="lg:col-span-3">
          <dl className="grid gap-x-4 sm:grid-cols-2">
            {shown.map(([k, v, icon, tone]) => <InfoRow key={k} icon={icon} tone={tone} label={k}>{v}</InfoRow>)}
          </dl>
        </Panel>}
        <Panel title="Login" icon={KeyRound} tone="purple" subtitle="The same account signs in to the mobile app." className={record ? "lg:col-span-2" : "lg:col-span-5"}>
          <dl className="space-y-0.5">
            <InfoRow icon={Mail} tone="neutral" label="Login email">{user?.email || "—"}</InfoRow>
            <InfoRow icon={ShieldCheck} tone="neutral" label="Access">
              <span className="flex flex-wrap items-center gap-2"><Badge tone="info">{ROLE_LABEL[user?.role ?? ""] ?? user?.role ?? "—"}</Badge>{user?.staffRole && user.staffRole !== user.role ? <span className="font-normal text-on-surface-variant">{user.staffRole}</span> : null}</span>
            </InfoRow>
            {staffId && <InfoRow icon={Fingerprint} tone="neutral" label="Staff ID" mono>{staffId}</InfoRow>}
          </dl>
          <Button variant="outline" onClick={signOut} disabled={busy} className="mt-4 h-11 w-full rounded-lg"><LogOut size={16} />Sign out</Button>
        </Panel>
      </div>
    </div>
  );
}
