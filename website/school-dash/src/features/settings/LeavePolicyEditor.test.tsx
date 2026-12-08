import { describe, expect, it } from "vitest";
import { LeavePolicyEditor } from "./LeavePolicyEditor";
import { getRow, renderUI, screen, seed, writes } from "@/test/render";

const policy = { id: "policy", types: [{ id: "CL", name: "Casual (CL)", type: "Casual Leave", total: 12 }, { id: "ML", name: "Medical (ML)", type: "Medical Leave", total: 10 }], checkInBy: "08:15" };
const save = () => screen.getByRole("button", { name: /Save leave policy/ });
const alert = () => screen.getByRole("alert").textContent;

describe("Leave policy editor", () => {
  it("creates set_leave_policy/policy from the defaults on first save", async () => {
    const { user } = renderUI(<LeavePolicyEditor />);
    expect(screen.getByText("Not saved yet")).toBeInTheDocument();
    await user.click(save());
    expect(getRow("set_leave_policy", "policy")).toMatchObject({ checkInBy: "08:15", types: expect.arrayContaining([{ id: "CL", name: "Casual (CL)", type: "Casual Leave", total: 12 }]) });
    expect(await screen.findByText("Leave policy saved")).toBeInTheDocument();
  });

  it("refuses an empty label", async () => {
    seed({ set_leave_policy: [policy] });
    const { user } = renderUI(<LeavePolicyEditor />);
    await user.clear(screen.getAllByLabelText("Label")[1]!);
    await user.click(save());
    expect(alert()).toBe("Every leave type needs a code, a label and a leave type");
    expect(writes).toHaveLength(0);
  });

  it("refuses duplicate codes", async () => {
    seed({ set_leave_policy: [policy] });
    const { user } = renderUI(<LeavePolicyEditor />);
    const code = screen.getAllByLabelText("Leave code")[1]!;
    await user.clear(code); await user.type(code, "CL");
    await user.click(save());
    expect(alert()).toBe("Leave codes must be unique");
    expect(writes).toHaveLength(0);
  });

  it("has no days or check-in fields (they live in Role Policies)", () => {
    seed({ set_leave_policy: [policy] });
    renderUI(<LeavePolicyEditor />);
    expect(screen.queryByLabelText("Days per year")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Check in by/)).not.toBeInTheDocument();
  });

  it("refuses removing every type", async () => {
    seed({ set_leave_policy: [policy] });
    const { user } = renderUI(<LeavePolicyEditor />);
    await user.click(screen.getByRole("button", { name: "Remove CL" }));
    await user.click(screen.getByRole("button", { name: "Remove ML" }));
    await user.click(save());
    expect(alert()).toBe("Add at least one leave type");
    expect(writes).toHaveLength(0);
  });

  it("saves an edited label and keeps the totals and check-in time", async () => {
    seed({ set_leave_policy: [policy] });
    const saved: string[] = [];
    const { user } = renderUI(<LeavePolicyEditor onSaved={(d) => saved.push(d)} />);
    const label = screen.getAllByLabelText("Label")[0]!;
    await user.clear(label); await user.type(label, "Casual");
    await user.click(save());
    expect(getRow("set_leave_policy", "policy")).toMatchObject({ checkInBy: "08:15", types: [{ id: "CL", name: "Casual", type: "Casual Leave", total: 12 }, policy.types[1]] });
    expect(saved).toEqual(["2 leave types"]);
  });
});
