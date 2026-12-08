import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import { RolePolicySettings } from "./RolePolicySettings";
import { getRow, renderUI, screen, seed, writes } from "@/test/render";

const policy = { id: "policy", types: [{ id: "CL", name: "Casual (CL)", type: "Casual Leave", total: 12 }, { id: "ML", name: "Medical (ML)", type: "Medical Leave", total: 10 }], checkInBy: "08:15" };
const staff = [{ id: "s1", designation: "Teacher" }];
const save = () => screen.getByRole("button", { name: /^Save/ });

describe("Role policies: default row", () => {
  it("shows the school check-in time and days per year from the leave policy", async () => {
    seed({ set_leave_policy: [policy], staff });
    renderUI(<RolePolicySettings />);
    expect(await screen.findByLabelText("Default check-in")).toHaveValue("08:15");
    expect(screen.getByLabelText("Default CL days")).toHaveValue("12");
    expect(screen.getByLabelText("Teacher CL days")).toHaveAttribute("placeholder", "12");
  });

  it("saves the default check-in time and days to set_leave_policy/policy", async () => {
    seed({ set_leave_policy: [policy], staff });
    const saved: string[] = [];
    const { user } = renderUI(<RolePolicySettings onSaved={(d) => saved.push(d)} />);
    fireEvent.change(await screen.findByLabelText("Default check-in"), { target: { value: "08:00" } });
    fireEvent.change(screen.getByLabelText("Default CL days"), { target: { value: "14" } });
    await user.click(save());
    expect(getRow("set_leave_policy", "policy")).toMatchObject({ checkInBy: "08:00", types: [{ ...policy.types[0], total: 14 }, policy.types[1]] });
    expect(getRow("set_role_policies", "teacher")).toBeUndefined();
    expect(saved).toEqual(["1 change: Default (check-in 08:00)"]);
  });

  it("refuses an empty default day count", async () => {
    seed({ set_leave_policy: [policy], staff });
    const { user } = renderUI(<RolePolicySettings />);
    fireEvent.change(await screen.findByLabelText("Default ML days"), { target: { value: "" } });
    await user.click(save());
    expect(screen.getByRole("alert").textContent).toBe("Default: ML days must be a whole number (0–365)");
    expect(writes).toHaveLength(0);
  });
});
