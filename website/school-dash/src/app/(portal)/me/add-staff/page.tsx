"use client";
import { Lock, UserPlus } from "lucide-react";
import { Callout, PortalHeader, Surface } from "@/components/portal/kit";
import { AddStaffFields } from "@/features/people/AddStaffFields";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";

export default function Page() {
  const { canAddStaff } = useStaffProfile();
  return <div className="mx-auto max-w-2xl">
    <PortalHeader title="Add staff" icon={UserPlus} tone="success" eyebrow="Staff" subtitle="Create a login for a colleague your designation may add." />
    {canAddStaff
      ? <Surface className="p-5 sm:p-6"><AddStaffFields /></Surface>
      : <Callout tone="warning" icon={Lock} title="Not available for your designation">Your designation cannot add staff. Contact your school administrator.</Callout>}
  </div>;
}
