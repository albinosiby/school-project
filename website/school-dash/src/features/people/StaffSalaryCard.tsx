"use client";
// Staff details > Salary (DATA_CONTRACT §19): the role's base salary, this person's increments (history, never deleted;
// a future one can be cancelled, one in effect needs a correcting entry) and the current monthly salary.
import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { Badge, Button, Card, Field, Input, LoadingSkeleton, Modal, useToast } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { formatPaise } from "@/features/settings/rolePolicies";
import { addStaffIncrement, cancelStaffIncrement, loadStaffSalary, type SalaryIncrement, type StaffSalary } from "./staffPayroll";
import { staffFormError } from "./staffProfiles";

/** tolerant read of the callable's answer (an older server or a test double may leave fields out) */
const salaryView = (r: Partial<StaffSalary> | null | undefined): StaffSalary => ({
  designation: String(r?.designation ?? ""), today: String(r?.today ?? new Date().toISOString().slice(0, 10)),
  basePaise: typeof r?.basePaise === "number" ? r.basePaise : null, incrementsPaise: Number(r?.incrementsPaise) || 0,
  monthlyPaise: typeof r?.monthlyPaise === "number" ? r.monthlyPaise : null, nextIncrementOn: r?.nextIncrementOn || null,
  increments: Array.isArray(r?.increments) ? r.increments : [],
});
const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${formatPaise(Math.abs(paise))}`;

export function StaffSalaryCard({ staffId }: { staffId: string }) {
  const toast = useToast();
  const [salary, setSalary] = useState<StaffSalary>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<SalaryIncrement>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    loadStaffSalary(staffId).then((r) => { if (active) setSalary(salaryView(r)); }).catch((e: unknown) => { if (active) setError(staffFormError(e)); });
    return () => { active = false; };
  }, [staffId, revision]);

  async function cancel(increment: SalaryIncrement) {
    setBusy(true);
    try {
      setSalary(salaryView(await cancelStaffIncrement(staffId, increment.id)));
      toast("Increment cancelled");
      setCancelling(undefined);
    } catch (e) {
      toast(staffFormError(e), "error");
    } finally { setBusy(false); }
  }

  return <Card className="min-w-0 p-5">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="t-label-caps text-on-surface-variant">Salary</h2>
      {salary && <Button variant="outline" size="sm" onClick={() => setAdding(true)}>Add increment</Button>}
    </div>
    {error ? <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm text-error">{error}</p>
      <Button variant="outline" size="sm" onClick={() => { setError(""); setRevision((v) => v + 1); }}>Try again</Button>
    </div> : !salary ? <LoadingSkeleton variant="table" label="Loading salary…" /> : <>
      <dl className="grid grid-cols-[minmax(0,10rem)_1fr] gap-2 text-sm">
        <dt className="text-outline">Current monthly salary</dt>
        <dd className="text-base font-semibold">{salary.monthlyPaise === null ? "—" : formatPaise(salary.monthlyPaise)}</dd>
        <dt className="text-outline">Role base{salary.designation ? ` (${salary.designation})` : ""}</dt>
        <dd>{salary.basePaise === null
          ? <span className="text-on-surface-variant">Not set. <Link className="font-semibold text-secondary hover:underline" href="/settings?section=role-policies">Set it in Role Policies</Link></span>
          : formatPaise(salary.basePaise)}</dd>
        <dt className="text-outline">Increments in effect</dt><dd>{signed(salary.incrementsPaise)}</dd>
        {salary.nextIncrementOn && <><dt className="text-outline">Next change</dt><dd>{fmtDate(salary.nextIncrementOn)}</dd></>}
      </dl>
      <h3 className="mb-2 mt-4 text-sm font-semibold">Increment history</h3>
      {salary.increments.length ? <ul className="divide-y divide-outline-variant/50 text-sm">
        {salary.increments.map((i) => {
          const future = i.effectiveFrom > salary.today;
          return <li key={i.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
            <div className="min-w-0">
              <div className={i.cancelled ? "line-through text-outline" : "font-medium"}>{signed(i.amountPaise)} from {fmtDate(i.effectiveFrom)}</div>
              {i.note && <div className="break-words text-on-surface-variant">{i.note}</div>}
              <div className="t-caption text-outline">Added by {i.byName || "an admin"}{i.at ? ` on ${fmtDate(i.at.slice(0, 10))}` : ""}
                {i.cancelled && ` · cancelled by ${i.cancelledByName || "an admin"}`}</div>
            </div>
            <div className="flex items-center gap-2">
              {i.cancelled ? <Badge>Cancelled</Badge> : future ? <Badge tone="info">Scheduled</Badge> : <Badge tone="success">In effect</Badge>}
              {!i.cancelled && future && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setCancelling(i)}>Cancel</Button>}
            </div>
          </li>;
        })}
      </ul> : <p className="text-sm text-on-surface-variant">No increments yet.</p>}
    </>}
    {adding && salary && <IncrementModal today={salary.today} onClose={() => setAdding(false)} onSave={async (input) => {
      setSalary(salaryView(await addStaffIncrement(staffId, input)));
      toast("Increment added");
    }} />}
    {cancelling && <Modal open title="Cancel this increment?" onClose={() => { if (!busy) setCancelling(undefined); }} footer={<>
      <Button variant="outline" disabled={busy} onClick={() => setCancelling(undefined)}>Keep it</Button>
      <Button disabled={busy} onClick={() => void cancel(cancelling)}>{busy ? "Cancelling…" : "Cancel increment"}</Button>
    </>}>
      <p className="text-sm">{signed(cancelling.amountPaise)} from {fmtDate(cancelling.effectiveFrom)} stays in the history, marked cancelled.</p>
    </Modal>}
  </Card>;
}

function IncrementModal({ today, onClose, onSave }: { today: string; onClose: () => void; onSave: (input: { amount: string; effectiveFrom: string; note: string; requestId: string }) => Promise<void> }) {
  const id = useId();
  const [requestId] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true); setError("");
    try {
      await onSave({ amount: String(form.get("amount") ?? ""), effectiveFrom: String(form.get("effectiveFrom") ?? ""), note: String(form.get("note") ?? ""), requestId });
      onClose();
    } catch (e) {
      setError(staffFormError(e));
    } finally { setSaving(false); }
  }
  return <Modal open title="Add increment" onClose={() => { if (!saving) onClose(); }} footer={<>
    <Button variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
    <Button type="submit" form={id} disabled={saving}>{saving ? "Saving…" : "Add increment"}</Button>
  </>}>
    <form id={id} onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <Field label="Amount per month (₹)" required hint="Use a negative amount to correct an earlier entry.">
        <Input name="amount" type="number" step="0.01" min="-99999999" max="99999999" required />
      </Field>
      <Field label="Effective from" required><Input name="effectiveFrom" type="date" defaultValue={today} required /></Field>
      <Field label="Note" className="sm:col-span-2"><Input name="note" maxLength={300} placeholder="Annual increment" /></Field>
      {error && <p role="alert" className="text-sm text-error sm:col-span-2">{error}</p>}
    </form>
  </Modal>;
}
