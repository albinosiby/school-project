"use client";
// Today's check-in card (contract §3 staff_attendance/{date}_{staffId}): the same punch-in / punch-out the teacher app's
// self-log does, with `source: "web"`. Used on the portal home and the Leave & check-in page.
import { useState } from "react";
import { AlarmClock, CheckCircle2, Fingerprint, LogIn, LogOut } from "lucide-react";
import { Panel } from "@/components/portal/kit";
import { Badge, Button, useToast } from "@/components/ui";
import { t12, useLeavePolicy } from "@/features/people/checkins";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { todayIso } from "../shared";
import { checkInDoc, checkOutPatch, dayId, hhmm, type StaffDay } from "./logic";
import { setPortalDoc, updatePortalDoc } from "./writes";

export function useMyDays() {
  const { staffId } = useStaffProfile();
  const days = useCollection<StaffDay>("staff_attendance", !!staffId, [["staffId", "==", staffId]] as const);
  return { ...days, rows: days.rows.filter((d) => d.staffId === staffId) };
}

export function CheckInCard() {
  const { user, staffId, teaching, ready } = useStaffProfile();
  const policy = useLeavePolicy();
  const toast = useToast();
  const now = useNow(30_000);
  const today = todayIso(new Date(now));
  const days = useMyDays();
  const rec = days.rows.find((d) => d.id === dayId(today, staffId) || d.date === today);
  const [busy, setBusy] = useState(false);
  const uid = user?.id ?? "";

  const checkIn = async () => {
    setBusy(true);
    try { await setPortalDoc("staff_attendance", dayId(today, staffId), checkInDoc(staffId, uid, today, hhmm(new Date()), policy.checkInBy)); toast("Checked in"); }
    catch { toast("Could not record your check-in", "error"); }
    finally { setBusy(false); }
  };
  const checkOut = async () => {
    if (!rec) return;
    setBusy(true);
    try { await updatePortalDoc("staff_attendance", rec.id, checkOutPatch(staffId, uid, hhmm(new Date()))); toast("Checked out"); }
    catch { toast("Could not record your check-out", "error"); }
    finally { setBusy(false); }
  };

  const status = rec?.status ?? "";
  const step = !rec?.in ? 0 : !rec.out ? 1 : 2;
  return (
    <Panel title="Today's check-in" icon={Fingerprint} tone={step === 2 ? "success" : step === 1 ? "brand" : "warning"} subtitle={`${today} · on time until ${t12(policy.checkInBy)}`}
      actions={rec && <Badge tone={status === "Late" ? "warning" : status === "Leave" ? "info" : "success"}>{status || "Present"}</Badge>}>
      {!ready || !staffId ? <p className="text-sm text-on-surface-variant">Loading your record…</p> : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-md bg-surface-container-low px-3 py-2.5"><p className="flex items-center gap-1.5 text-xs text-on-surface-variant"><LogIn size={13} className="text-secondary" />In</p><p className="mt-0.5 text-lg font-bold tabular-nums">{rec?.in ? t12(rec.in) : "—"}</p></div>
            <div className="rounded-md bg-surface-container-low px-3 py-2.5"><p className="flex items-center gap-1.5 text-xs text-on-surface-variant"><LogOut size={13} className="text-secondary" />Out</p><p className="mt-0.5 text-lg font-bold tabular-nums">{rec?.out ? t12(rec.out) : "—"}</p></div>
          </div>
          <div className="mt-3">
            {!rec?.in && <Button className="h-11 w-full rounded-lg" onClick={checkIn} disabled={busy || !days.ready}><AlarmClock size={16} />Check in</Button>}
            {rec?.in && !rec.out && <Button variant="outline" className="h-11 w-full rounded-lg" onClick={checkOut} disabled={busy}><LogOut size={16} />Check out</Button>}
            {rec?.in && rec.out && <p className="flex items-center justify-center gap-2 rounded-lg bg-success-container py-2.5 text-sm font-semibold text-success"><CheckCircle2 size={16} />Day complete</p>}
          </div>
        </>
      )}
      {rec?.note && <p className="mt-2 text-xs text-on-surface-variant">{rec.note}</p>}
      {!teaching && !rec && days.ready && <p className="mt-2 text-xs text-outline">Your check-in is recorded against your staff record for the office&apos;s attendance register.</p>}
    </Panel>
  );
}
