import { beforeEach, describe, expect, it } from "vitest";
import { GatePassView } from "./GatePassView";
import { authState, dialog, field, renderUI, rowsOf, screen, seed, within } from "@/test/render";

const teacher = { id: "uid_t", email: "t@s.in", organizationName: "", schoolId: "sch_test", role: "teacher" as const, staffId: "stf_1", staffRole: "teacher", name: "Anita" };

describe("GatePassView", () => {
  beforeEach(() => { authState.user = teacher; });

  it("shows disabled message when school.gatePass is off", () => {
    seed({ school: [{ id: "school", gatePass: false }] });
    renderUI(<GatePassView />);
    expect(screen.getByText("Gate passes are turned off")).toBeInTheDocument();
  });

  it("creates, edits and withdraws a staff gate pass when enabled", async () => {
    seed({
      school: [{ id: "school", gatePass: true }],
      staff: [{ id: "stf_1", name: "Anita Rao" }],
    });
    const { user } = renderUI(<GatePassView />);
    await user.click(screen.getAllByRole("button", { name: "Request gate pass" })[0]!);
    const d = dialog("Request gate pass");
    await user.type(field("Reason", d), "Bank work");
    await user.click(within(d).getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Gate pass request sent")).toBeInTheDocument();
    expect(rowsOf("gate_passes")).toHaveLength(1);
    expect(rowsOf("gate_passes")[0]).toMatchObject({
      kind: "staff", staffId: "stf_1", teacherId: "stf_1", name: "Anita Rao", reason: "Bank work", status: "Pending",
    });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const ed = dialog("Edit gate pass");
    await user.clear(field("Reason", ed));
    await user.type(field("Reason", ed), "Doctor visit");
    await user.click(within(ed).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Gate pass updated")).toBeInTheDocument();
    expect(rowsOf("gate_passes")[0]).toMatchObject({ reason: "Doctor visit", status: "Pending" });
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    const wd = dialog("Withdraw gate pass");
    await user.click(within(wd).getByRole("button", { name: "Withdraw" }));
    expect(await screen.findByText("Gate pass request withdrawn")).toBeInTheDocument();
    expect(rowsOf("gate_passes")).toHaveLength(0);
  });
});
