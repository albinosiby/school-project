const test = require("node:test");
const assert = require("node:assert/strict");
const roles = require("./rolePolicies");
const { staffSelfCard } = require("./staffSelf");
const { crewCheckInBy } = require("./crewNotices");

const inc = (id, amountPaise, effectiveFrom, extra = {}) => ({ id, amountPaise, effectiveFrom, note: "", by: "u1", byName: "Admin", at: `${effectiveFrom}T00:00:00.000Z`, ...extra });

test("roleSlug gives a stable doc id per designation", () => {
  assert.equal(roles.roleSlug("Bus Attendant"), "bus-attendant");
  assert.equal(roles.roleSlug("  Head of Department "), "head-of-department");
  assert.equal(roles.roleSlug("Lab Assistant/Tech."), "lab-assistant-tech");
  assert.equal(roles.roleSlug("Driver"), "driver");
  assert.equal(roles.roleSlug("—"), "");
  assert.equal(roles.roleSlug(undefined), "");
  assert.equal(roles.designationOf({ designation: "Electrician", role: "staff" }), "Electrician");
  assert.equal(roles.designationOf({ role: "Teacher" }), "Teacher");
  assert.equal(roles.crewDesignation("attendant"), "Bus Attendant");
  assert.equal(roles.crewDesignation("driver"), "Driver");
});

test("current salary = role base + increments in effect (the owner's Electrician example)", () => {
  const today = "2026-12-03";
  const ravi = [inc("a", 200000, "2026-11-01")];
  assert.equal(roles.salaryState({ basePaise: 1500000, increments: ravi, today }).monthlyPaise, 1700000);
  assert.equal(roles.salaryState({ basePaise: 1500000, increments: [], today }).monthlyPaise, 1500000);
  // the role base is raised: Ravi keeps his increment on top
  assert.equal(roles.salaryState({ basePaise: 1600000, increments: ravi, today }).monthlyPaise, 1800000);
  assert.equal(roles.salaryState({ basePaise: 1600000, increments: [], today }).monthlyPaise, 1600000);
});

test("future, cancelled and correcting increments", () => {
  const today = "2026-12-03";
  const list = [
    inc("a", 200000, "2026-06-01"),
    inc("b", -50000, "2026-07-01", { note: "correction" }),
    inc("c", 100000, "2026-12-03"),
    inc("d", 300000, "2027-04-01"),
    inc("e", 900000, "2026-01-01", { cancelled: true }),
    inc("f", 100000, "2027-01-01"),
    { id: "bad", amountPaise: "x", effectiveFrom: "2026-01-01" },
  ];
  const s = roles.salaryState({ basePaise: 1000000, increments: list, today });
  assert.equal(s.incrementsPaise, 250000);
  assert.equal(s.monthlyPaise, 1250000);
  assert.deepEqual(s.lastIncrement, { amountPaise: 100000, effectiveFrom: "2026-12-03" }, "effective today counts");
  assert.equal(s.nextIncrementOn, "2027-01-01");
  // no role base yet: no salary to show
  assert.equal(roles.salaryState({ basePaise: null, increments: list, today }).monthlyPaise, null);
  assert.equal(roles.salaryState({ today }).lastIncrement, null);
});

test("role fallback: check-in time and leave totals", () => {
  assert.equal(roles.effectiveCheckIn({ checkIn: "09:00", checkOut: "17:00" }, "08:15"), "09:00");
  assert.equal(roles.effectiveCheckIn({ checkIn: "", checkOut: "17:00" }, "08:15"), "08:15");
  assert.equal(roles.effectiveCheckIn(null, "06:30"), "06:30");
  assert.deepEqual(roles.roleTiming({ checkIn: "9:00", checkOut: "17:30" }), { checkIn: "", checkOut: "17:30" });
  assert.deepEqual(roles.roleLeaveQuota({ leaveQuota: { CL: 10, ML: 400, "bad/key": 1, DL: 2.5, Sick: 6 } }), { CL: 10, Sick: 6 });
  assert.deepEqual(roles.roleLeaveQuota({ leaveQuota: [1, 2] }), {});
  assert.equal(roles.effectiveLeaveTotal({ id: "CL", total: 12 }, { CL: 8 }), 8);
  assert.equal(roles.effectiveLeaveTotal({ id: "ML", total: 10 }, { CL: 8 }), 10);
  assert.equal(roles.effectiveLeaveTotal({ id: "CL", total: 12 }, {}), 12);
  assert.equal(roles.effectiveLeaveTotal({ id: "CL", total: 12 }, { CL: 0 }), 0, "a quota of 0 overrides");
});

test("crew reminders use the role's check-in time, else the transport policy", () => {
  const policies = { driver: { checkIn: "06:00" }, attendant: undefined };
  assert.equal(crewCheckInBy("driver", policies, "06:30"), "06:00");
  assert.equal(crewCheckInBy("attendant", policies, "06:30"), "06:30");
  assert.equal(crewCheckInBy("attendant", { attendant: { checkIn: "07:10" } }, "06:30"), "07:10");
  assert.equal(crewCheckInBy("driver", {}, "06:45"), "06:45");
});

test("staff_self carries own timing, quota and salary only", () => {
  const card = staffSelfCard({ firstName: "Ravi", designation: "Electrician" }, {
    now: "2026-12-03T00:00:00.000Z",
    role: { policy: { designation: "Electrician", checkIn: "09:00", checkOut: "17:00", leaveQuota: { CL: 8 } }, basePaise: 1500000,
      increments: [inc("a", 200000, "2026-11-01"), inc("b", 100000, "2027-01-01")], today: "2026-12-03" },
  });
  assert.deepEqual(card.timing, { checkIn: "09:00", checkOut: "17:00" });
  assert.deepEqual(card.leaveQuota, { CL: 8 });
  assert.deepEqual(card.salary, { monthlyPaise: 1700000, asOf: "2026-12-03", lastIncrement: { amountPaise: 200000, effectiveFrom: "2026-11-01" } });
  assert.equal(JSON.stringify(card).includes("1500000"), false, "the role base is not on the card");
  assert.equal(JSON.stringify(card).includes("2027-01-01"), false, "future increments are not on the card");
  const bare = staffSelfCard(null, { now: "x" });
  assert.deepEqual(bare.timing, { checkIn: "", checkOut: "" });
  assert.deepEqual(bare.leaveQuota, {});
  assert.equal(bare.salary, null);
});

test("increment input, cancelling only while in the future", () => {
  assert.deepEqual(roles.incrementInput({ amount: "2,000", effectiveFrom: "2026-12-01", note: " raise " }, "2026-12-03"),
    { amountPaise: 200000, effectiveFrom: "2026-12-01", note: "raise" });
  assert.equal(roles.incrementInput({ amount: "-500.5", effectiveFrom: "2027-01-01" }, "2026-12-03").amountPaise, -50050);
  assert.equal(roles.incrementInput({ amount: "−500", effectiveFrom: "2027-01-01" }, "2026-12-03").amountPaise, -50000);
  assert.throws(() => roles.incrementInput({ amount: "0", effectiveFrom: "2027-01-01" }, "2026-12-03"));
  assert.throws(() => roles.incrementInput({ amount: "abc", effectiveFrom: "2027-01-01" }, "2026-12-03"));
  assert.throws(() => roles.incrementInput({ amount: "100", effectiveFrom: "2026-02-30" }, "2026-12-03"));
  assert.throws(() => roles.incrementInput({ amount: "100", effectiveFrom: "2029-01-01" }, "2026-12-03"));
  assert.throws(() => roles.incrementInput({ amount: "100", effectiveFrom: "2027-01-01", note: "x".repeat(301) }, "2026-12-03"));

  const list = [inc("past", 100, "2026-12-03"), inc("future", 200, "2026-12-04")];
  const by = { uid: "u2", name: "Owner", at: "2026-12-03T10:00:00.000Z" };
  assert.throws(() => roles.cancelIncrement(list, "past", "2026-12-03", by), /already in effect/);
  assert.throws(() => roles.cancelIncrement(list, "nope", "2026-12-03", by), /could not be found/);
  const after = roles.cancelIncrement(list, "future", "2026-12-03", by);
  assert.equal(after.length, 2, "history is never deleted");
  assert.equal(after[1].cancelled, true);
  assert.equal(after[1].cancelledByName, "Owner");
  assert.equal(roles.salaryState({ basePaise: 0, increments: after, today: "2026-12-05" }).monthlyPaise, 100);
  assert.equal(roles.addIncrement(list, inc("n", 1, "2026-12-10")).length, 3);
  assert.throws(() => roles.addIncrement(Array.from({ length: roles.MAX_INCREMENTS }, (_, i) => inc(`i${i}`, 1, "2026-01-01")), inc("n", 1, "2026-12-10")));
});

test("role salary table input", () => {
  assert.deepEqual(roles.roleSalaryInput([{ designation: "Electrician", baseSalary: "15000" }, { designation: "Driver", baseSalary: "" }]), [
    { slug: "electrician", designation: "Electrician", basePaise: 1500000 },
    { slug: "driver", designation: "Driver", basePaise: null },
  ]);
  assert.throws(() => roles.roleSalaryInput([{ designation: "Electrician", baseSalary: "-1" }]));
  assert.throws(() => roles.roleSalaryInput([{ designation: "Driver", baseSalary: "1" }, { designation: "driver", baseSalary: "2" }]), /twice/);
  assert.throws(() => roles.roleSalaryInput([]));
});
