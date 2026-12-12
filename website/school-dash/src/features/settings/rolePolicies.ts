"use client";
// Role policies (DATA_CONTRACT §19): check-in / check-out time and leave quota per designation in
// set_role_policies/{slug}; base salary per designation through the admin-only manageStaffPayroll callable.
import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";
import { useCollection } from "@/lib/useCollection";
import { options } from "@/features/people/staffProfiles";
import { isHHmm, toMins } from "@/features/people/checkins";

/** set_role_policies/{slug} */
export type RolePolicy = { id: string; designation: string; checkIn?: string; checkOut?: string; leaveQuota?: Record<string, number>; updatedAt?: string };
export type RoleTiming = { checkIn: string; checkOut: string };
export type RoleSalary = { slug: string; designation: string; basePaise: number | null; updatedAt?: string };

/** Crew leave types (tr_crew_leaves.type); the quota of Driver / Bus Attendant is keyed by these. */
export const CREW_LEAVE_TYPES = ["Casual", "Sick", "Emergency", "Other"] as const;
export const CREW_ROLE_SLUGS = ["driver", "bus-attendant"];

/** "Bus Attendant" -> "bus-attendant" (same as functions/rolePolicies.js roleSlug). */
export const roleSlug = (designation: string | null | undefined) =>
  String(designation ?? "").trim().slice(0, 100).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

/** The designation a staff doc belongs to: profile designation, else the legacy role label. */
export const designationOf = (member: { designation?: string; role?: string }) => (member.designation || "").trim() || (member.role || "").trim();
export const isCrewRole = (slug: string) => CREW_ROLE_SLUGS.includes(slug);
/** Bus crew (tr_crew.role) → the designation of their staff profile. */
export const crewDesignation = (role: string | undefined) => (/attendant|helper/i.test(role ?? "") ? "Bus Attendant" : "Driver");

/** Role timing of a policy doc ("" for a missing or malformed time). */
export const roleTiming = (policy?: Partial<RolePolicy> | null): RoleTiming => ({
  checkIn: isHHmm(policy?.checkIn) ? policy!.checkIn! : "",
  checkOut: isHHmm(policy?.checkOut) ? policy!.checkOut! : "",
});

/** The check-in time someone is late after: the role's, else the fallback (school or transport policy). */
export const effectiveCheckIn = (timing: RoleTiming | undefined, fallback: string) => (timing?.checkIn ? timing.checkIn : fallback);

/** Left early: checked out before the role's check-out time (no role time → never), or the app said so (earlyOut). */
export const isEarlyOut = (out: string | null | undefined, timing: RoleTiming | undefined, earlyOut?: boolean) => {
  if (earlyOut === true) return true;
  const a = toMins(out), b = toMins(timing?.checkOut);
  return !Number.isNaN(a) && !Number.isNaN(b) && a < b;
};

/** Every designation the editor offers: the profile options (except "Other"), plus any used by staff or already saved. */
export function roleDesignations(staff: { designation?: string; role?: string; deleted?: boolean }[], saved: { designation: string }[]) {
  const base = [...options.teachingDesignations, ...options.nonTeachingDesignations].filter((d) => d !== "Other");
  const seen = new Map<string, string>();
  for (const d of [...base, ...saved.map((p) => p.designation), ...staff.filter((s) => !s.deleted).map(designationOf)]) {
    const slug = roleSlug(d);
    if (slug && !seen.has(slug)) seen.set(slug, d.trim());
  }
  return [...seen.entries()].map(([slug, designation]) => ({ slug, designation }));
}

/** Staff per role slug (deleted staff excluded). */
export function staffCountByRole(staff: { designation?: string; role?: string; deleted?: boolean }[]) {
  const counts = new Map<string, number>();
  for (const s of staff) {
    if (s.deleted) continue;
    const slug = roleSlug(designationOf(s));
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  return counts;
}

/** One editable row of Settings > Role policies. Quota and salary are text ("" = no override / no base). */
export type RoleDraft = { slug: string; designation: string; checkIn: string; checkOut: string; quota: Record<string, string>; baseSalary: string };

export function validateRoleDraft(row: RoleDraft, typeIds: readonly string[]): string {
  if (row.checkIn && !isHHmm(row.checkIn)) return `${row.designation}: enter the check-in time as HH:mm`;
  if (row.checkOut && !isHHmm(row.checkOut)) return `${row.designation}: enter the check-out time as HH:mm`;
  if (row.checkIn && row.checkOut && toMins(row.checkOut) <= toMins(row.checkIn)) return `${row.designation}: check-out must be after check-in`;
  for (const id of typeIds) {
    const v = (row.quota[id] ?? "").trim();
    if (v && !(/^\d{1,3}$/.test(v) && Number(v) <= 365)) return `${row.designation}: ${id} quota must be a whole number of days (0–365)`;
  }
  const salary = row.baseSalary.trim().replace(/,/g, "");
  if (salary && !/^\d{1,8}(\.\d{1,2})?$/.test(salary)) return `${row.designation}: enter the base salary in rupees`;
  return "";
}

/** The set_role_policies doc of a draft row, or null when the row sets nothing (the doc is removed). */
export function rolePolicyDoc(row: RoleDraft, typeIds: readonly string[]) {
  const leaveQuota: Record<string, number> = {};
  for (const id of typeIds) {
    const v = (row.quota[id] ?? "").trim();
    if (v) leaveQuota[id] = Number(v);
  }
  if (!row.checkIn && !row.checkOut && !Object.keys(leaveQuota).length) return null;
  return { designation: row.designation, checkIn: row.checkIn, checkOut: row.checkOut, leaveQuota };
}

/** Same comparable shape for the saved doc and a draft (decides what to write). */
export const policyKey = (p: { checkIn?: string; checkOut?: string; leaveQuota?: Record<string, number> } | null | undefined) =>
  p ? JSON.stringify([p.checkIn ?? "", p.checkOut ?? "", Object.entries(p.leaveQuota ?? {}).sort(([a], [b]) => a.localeCompare(b))]) : "";

/** paise -> "15000" / "15000.50" for an input */
export const rupeesInput = (paise: number | null | undefined) =>
  paise === null || paise === undefined ? "" : paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100);
export const salaryKey = (value: string) => {
  const v = value.trim().replace(/,/g, "");
  return v === "" ? "" : String(Math.round(Number(v) * 100));
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
/** 1700000 -> "₹17,000"; negative -> "-₹500" */
export const formatPaise = (paise: number) => inr.format(paise / 100);

/** set_role_policies as { slug → timing } for the check-in views. */
export function useRoleTimings() {
  const col = useCollection<RolePolicy>("set_role_policies");
  const timings = new Map(col.rows.map((p) => [p.id, roleTiming(p)]));
  return { ready: col.ready, rows: col.rows, timingFor: (designation: string) => timings.get(roleSlug(designation)) };
}

const payroll = <Result>(input: Record<string, unknown>) =>
  httpsCallable<Record<string, unknown>, Result>(functions, "manageStaffPayroll")(input).then((r) => r.data);
export const listRoleSalaries = () => payroll<{ roles: RoleSalary[] }>({ action: "listRoleSalaries" });
export const saveRoleSalaries = (roles: { designation: string; baseSalary: string }[]) =>
  payroll<{ roles: RoleSalary[] }>({ action: "saveRoleSalaries", roles });
