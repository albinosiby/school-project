"use client";
// Settings > Role Policies (DATA_CONTRACT §19): per designation the check-in / check-out time, the leave quota per leave type
// (overriding the leave policy totals) and the monthly base salary. Timings and quotas are set_role_policies/{slug}; base
// salaries live in the private payroll area and go through the admin-only manageStaffPayroll callable.
import { useEffect, useMemo, useState } from "react";
import { doc, writeBatch } from "firebase/firestore";
import { Save } from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, LoadingSkeleton, useToast } from "@/components/ui";
import { auth, db } from "@/lib/firebase";
import { currentSchoolId, useCollection } from "@/lib/useCollection";
import { useLeavePolicy } from "@/features/people/checkins";
import {
  CREW_LEAVE_TYPES, isCrewRole, listRoleSalaries, policyKey, roleDesignations, rolePolicyDoc, roleTiming, rupeesInput, salaryKey,
  saveRoleSalaries, staffCountByRole, validateRoleDraft, type RoleDraft, type RolePolicy, type RoleSalary,
} from "./rolePolicies";

type StaffRow = { id: string; designation?: string; role?: string; deleted?: boolean };

export function RolePolicySettings({ onSaved }: { onSaved?: (detail: string) => void }) {
  const toast = useToast();
  const policies = useCollection<RolePolicy>("set_role_policies");
  const staff = useCollection<StaffRow>("staff");
  const leave = useLeavePolicy();
  const [salaries, setSalaries] = useState<RoleSalary[] | null>(null);
  const [salaryError, setSalaryError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, RoleDraft>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState({ checkIn: "", checkOut: "" });
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    listRoleSalaries().then((r) => { if (active) setSalaries(r.roles); })
      .catch(() => { if (active) { setSalaries([]); setSalaryError("Base salaries are visible to school admins only."); } });
    return () => { active = false; };
  }, []);

  const officeTypes = leave.types.map((t) => t.id);
  const counts = useMemo(() => staffCountByRole(staff.rows), [staff.rows]);
  const saved = useMemo(() => new Map(policies.rows.map((p) => [p.id, p])), [policies.rows]);
  const salaryBySlug = useMemo(() => new Map((salaries ?? []).map((s) => [s.slug, s])), [salaries]);

  const ready = policies.ready && staff.ready && leave.ready && salaries !== null;
  if (!ready) return <LoadingSkeleton variant="table" label="Loading role policies…" />;
  if (policies.error) return <div role="alert"><p>Could not load role policies.</p><Button variant="outline" onClick={policies.reload}>Retry</Button></div>;

  const typesOf = (slug: string): readonly string[] => (isCrewRole(slug) ? CREW_LEAVE_TYPES : officeTypes);
  const savedDraft = (slug: string, designation: string): RoleDraft => {
    const p = saved.get(slug);
    const t = roleTiming(p);
    const quota: Record<string, string> = {};
    for (const [k, v] of Object.entries(p?.leaveQuota ?? {})) quota[k] = String(v);
    return { slug, designation: p?.designation || designation, checkIn: t.checkIn, checkOut: t.checkOut, quota, baseSalary: rupeesInput(salaryBySlug.get(slug)?.basePaise) };
  };
  const all = roleDesignations(staff.rows, policies.rows).map((r) => drafts[r.slug] ?? savedDraft(r.slug, r.designation));
  const isDirty = (r: RoleDraft) => {
    const before = savedDraft(r.slug, r.designation);
    return policyKey(rolePolicyDoc(r, typesOf(r.slug))) !== policyKey(rolePolicyDoc(before, typesOf(r.slug)))
      || salaryKey(r.baseSalary) !== salaryKey(before.baseSalary);
  };
  const visible = all.filter((r) => showAll || (counts.get(r.slug) ?? 0) > 0 || saved.has(r.slug) || salaryBySlug.has(r.slug) || drafts[r.slug]);
  const dirty = all.filter(isDirty);
  const edit = (slug: string, patch: Partial<RoleDraft>) => {
    const row = all.find((r) => r.slug === slug)!;
    setDrafts((d) => ({ ...d, [slug]: { ...row, ...patch } }));
    setError("");
  };
  const applyBulk = () => {
    const next = { ...drafts };
    for (const slug of selected) {
      const row = all.find((r) => r.slug === slug);
      if (row) next[slug] = { ...row, ...(bulk.checkIn ? { checkIn: bulk.checkIn } : {}), ...(bulk.checkOut ? { checkOut: bulk.checkOut } : {}) };
    }
    setDrafts(next);
  };

  async function save() {
    if (saving || !dirty.length) return;
    for (const r of dirty) {
      const problem = validateRoleDraft(r, typesOf(r.slug));
      if (problem) { setError(problem); return; }
    }
    setSaving(true); setError("");
    try {
      const sid = currentSchoolId();
      if (!sid) throw new Error("Not signed in");
      const batch = writeBatch(db);
      let policyWrites = 0;
      const salaryRows: { designation: string; baseSalary: string }[] = [];
      for (const r of dirty) {
        const before = savedDraft(r.slug, r.designation);
        const next = rolePolicyDoc(r, typesOf(r.slug));
        if (policyKey(next) !== policyKey(rolePolicyDoc(before, typesOf(r.slug)))) {
          const ref = doc(db, "schools", sid, "set_role_policies", r.slug);
          if (next) batch.set(ref, { ...next, updatedAt: new Date().toISOString(), updatedBy: auth.currentUser?.uid ?? "" });
          else batch.delete(ref);
          policyWrites++;
        }
        if (!salaryError && salaryKey(r.baseSalary) !== salaryKey(before.baseSalary)) salaryRows.push({ designation: r.designation, baseSalary: r.baseSalary.trim().replace(/,/g, "") });
      }
      if (policyWrites) await batch.commit();
      if (salaryRows.length) setSalaries((await saveRoleSalaries(salaryRows)).roles);
      setDrafts({}); setSelected(new Set());
      onSaved?.(`${dirty.length} role${dirty.length === 1 ? "" : "s"}: ${dirty.map((r) => r.designation).join(", ")}`);
      toast("Role policies saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Firebase:\s*/, "") : "Could not save role policies.");
    } finally { setSaving(false); }
  }

  const table = (title: string, rows: RoleDraft[], types: readonly string[], hint: string) => <div className="mt-4">
    <h3 className="font-semibold">{title}</h3>
    <p className="mb-2 text-xs text-on-surface-variant">{hint}</p>
    <div className="overflow-x-auto rounded-lg border border-outline-variant/60"><table className="w-full text-left text-sm">
      <thead className="bg-surface-container-low t-label-caps !text-[11px] text-on-surface-variant"><tr>
        <th className="p-2 w-8"><Checkbox aria-label={`Select all ${title}`} checked={rows.length > 0 && rows.every((r) => selected.has(r.slug))}
          onChange={(e) => setSelected((s) => { const n = new Set(s); for (const r of rows) { if (e.target.checked) n.add(r.slug); else n.delete(r.slug); } return n; })} /></th>
        <th className="p-2">Designation</th><th className="p-2">Staff</th><th className="p-2">Check-in</th><th className="p-2">Check-out</th>
        {types.map((t) => <th key={t} className="p-2" title={`${t} days per year`}>{t}</th>)}
        {!salaryError && <th className="p-2">Base salary (₹/month)</th>}
      </tr></thead>
      <tbody>{rows.map((r) => {
        const count = counts.get(r.slug) ?? 0;
        return <tr key={r.slug} className="border-t border-outline-variant/50">
          <td className="p-2"><Checkbox aria-label={`Select ${r.designation}`} checked={selected.has(r.slug)}
            onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(r.slug); else n.delete(r.slug); return n; })} /></td>
          <td className="p-2 font-medium">{r.designation}{isDirty(r) && <Badge tone="warning" className="ml-2">Unsaved</Badge>}</td>
          <td className="p-2"><Badge tone={count ? "info" : "neutral"}>{count} staff</Badge></td>
          <td className="p-2 w-32"><Input aria-label={`${r.designation} check-in`} type="time" value={r.checkIn} onChange={(e) => edit(r.slug, { checkIn: e.target.value })} /></td>
          <td className="p-2 w-32"><Input aria-label={`${r.designation} check-out`} type="time" value={r.checkOut} onChange={(e) => edit(r.slug, { checkOut: e.target.value })} /></td>
          {types.map((t) => <td key={t} className="p-2 w-20"><Input aria-label={`${r.designation} ${t} days`} inputMode="numeric" value={r.quota[t] ?? ""}
            placeholder={isCrewRole(r.slug) ? "—" : String(leave.types.find((x) => x.id === t)?.total ?? "")}
            onChange={(e) => edit(r.slug, { quota: { ...r.quota, [t]: e.target.value.replace(/\D/g, "").slice(0, 3) } })} /></td>)}
          {!salaryError && <td className="p-2 w-36"><Input aria-label={`${r.designation} base salary`} inputMode="decimal" value={r.baseSalary} placeholder="Not set"
            onChange={(e) => edit(r.slug, { baseSalary: e.target.value.replace(/[^\d.,]/g, "") })} /></td>}
        </tr>;
      })}</tbody>
    </table></div>
  </div>;

  const office = visible.filter((r) => !isCrewRole(r.slug));
  const crew = visible.filter((r) => isCrewRole(r.slug));
  return <div>
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-outline-variant/60 p-3">
      <span className="text-sm text-on-surface-variant">{selected.size} selected</span>
      <Field label="Check-in for selected" className="w-40"><Input type="time" value={bulk.checkIn} onChange={(e) => setBulk({ ...bulk, checkIn: e.target.value })} /></Field>
      <Field label="Check-out for selected" className="w-40"><Input type="time" value={bulk.checkOut} onChange={(e) => setBulk({ ...bulk, checkOut: e.target.value })} /></Field>
      <Button size="sm" variant="outline" disabled={!selected.size || (!bulk.checkIn && !bulk.checkOut)} onClick={applyBulk}>Apply to selected</Button>
      <label className="ml-auto flex items-center gap-2 text-sm"><Checkbox checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />Show all designations</label>
    </div>
    {table("Staff and teacher roles", office, officeTypes,
      "Leave days per year override the leave policy totals (shown greyed) for this role. Empty times fall back to the leave policy's check-in time.")}
    {crew.length > 0 && table("Bus crew roles", crew, CREW_LEAVE_TYPES,
      "Crew leave days per year by leave type. Empty check-in falls back to the transport check-in time; the crew reminder goes 15 minutes before.")}
    {salaryError ? <p className="mt-2 text-xs text-outline">{salaryError}</p>
      : <p className="mt-2 text-xs text-outline">A base salary applies to everyone in the role; personal increments are added on each staff member&apos;s Salary section. Staff see only their own salary in the app.</p>}
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <Button onClick={save} disabled={saving || !dirty.length}><Save size={16} />{saving ? "Saving…" : `Save ${dirty.length || ""} role${dirty.length === 1 ? "" : "s"}`.replace("  ", " ")}</Button>
      {dirty.length > 0 && <Button variant="ghost" disabled={saving} onClick={() => { setDrafts({}); setError(""); }}>Discard changes</Button>}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </div>
  </div>;
}
