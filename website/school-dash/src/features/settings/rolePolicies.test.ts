import { describe, expect, it } from "vitest";
import {
  crewDesignation, designationOf, effectiveCheckIn, formatPaise, isEarlyOut, policyKey, roleDesignations, rolePolicyDoc, roleSlug, roleTiming,
  rupeesInput, salaryKey, staffCountByRole, validateRoleDraft, type RoleDraft,
} from "./rolePolicies";

const draft = (patch: Partial<RoleDraft> = {}): RoleDraft => ({ slug: "electrician", designation: "Electrician", checkIn: "", checkOut: "", quota: {}, baseSalary: "", ...patch });

describe("role policies", () => {
  it("slugs designations like the server", () => {
    expect(roleSlug("Bus Attendant")).toBe("bus-attendant");
    expect(roleSlug(" Head of Department ")).toBe("head-of-department");
    expect(roleSlug("Lab Assistant/Tech.")).toBe("lab-assistant-tech");
    expect(designationOf({ designation: "", role: "Teacher" })).toBe("Teacher");
    expect(crewDesignation("attendant")).toBe("Bus Attendant");
    expect(crewDesignation("driver")).toBe("Driver");
  });

  it("falls back to the policy check-in and judges left early only with a role check-out", () => {
    const t = roleTiming({ checkIn: "09:00", checkOut: "17:00" });
    expect(effectiveCheckIn(t, "08:15")).toBe("09:00");
    expect(effectiveCheckIn(roleTiming({ checkIn: "9:00" }), "08:15")).toBe("08:15");
    expect(effectiveCheckIn(undefined, "06:30")).toBe("06:30");
    expect(isEarlyOut("16:30", t)).toBe(true);
    expect(isEarlyOut("17:00", t)).toBe(false);
    expect(isEarlyOut("12:00", undefined)).toBe(false);
    expect(isEarlyOut("18:00", undefined, true)).toBe(true);
  });

  it("lists designations with staff counts", () => {
    const staff = [{ designation: "Electrician" }, { designation: "electrician" }, { role: "Teacher" }, { designation: "Gardener" }, { designation: "Gardener", deleted: true }];
    const counts = staffCountByRole(staff);
    expect(counts.get("electrician")).toBe(2);
    expect(counts.get("gardener")).toBe(1);
    const roles = roleDesignations(staff, [{ designation: "Night Warden" }]);
    expect(roles.find((r) => r.slug === "gardener")?.designation).toBe("Gardener");
    expect(roles.some((r) => r.slug === "night-warden")).toBe(true);
    expect(roles.some((r) => r.slug === "other")).toBe(false);
  });

  it("validates and builds the policy doc", () => {
    expect(validateRoleDraft(draft({ checkIn: "09:00", checkOut: "08:00" }), ["CL"])).toMatch(/after check-in/);
    expect(validateRoleDraft(draft({ quota: { CL: "400" } }), ["CL"])).toMatch(/CL quota/);
    expect(validateRoleDraft(draft({ baseSalary: "15,000" }), ["CL"])).toBe("");
    expect(validateRoleDraft(draft({ baseSalary: "abc" }), ["CL"])).toMatch(/base salary/);
    expect(rolePolicyDoc(draft(), ["CL"])).toBeNull();
    const doc = rolePolicyDoc(draft({ checkIn: "09:00", quota: { CL: "8", ML: "" } }), ["CL", "ML"]);
    expect(doc).toEqual({ designation: "Electrician", checkIn: "09:00", checkOut: "", leaveQuota: { CL: 8 } });
    expect(policyKey(doc)).toBe(policyKey({ checkIn: "09:00", checkOut: "", leaveQuota: { CL: 8 } }));
  });

  it("formats salaries", () => {
    expect(rupeesInput(1500000)).toBe("15000");
    expect(rupeesInput(1500050)).toBe("15000.50");
    expect(rupeesInput(null)).toBe("");
    expect(salaryKey("15,000")).toBe(salaryKey("15000.00"));
    expect(formatPaise(1700000)).toBe("₹17,000");
  });
});
