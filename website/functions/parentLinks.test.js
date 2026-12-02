const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parentLinks, linksEqual, linkFieldsChanged } = require("./parentLinks");

const asha = { id: "stu1", classId: "cls_5B", grn: 1201, busId: "bus_01" };
const ravi = { id: "stu2", classId: "cls_3A", grn: "1188", busId: "bus_02" };

test("busIds lists each child's bus once, sorted, next to the other link arrays", () => {
  assert.deepEqual(parentLinks([ravi, asha, { id: "stu3", classId: "cls_5B", busId: "bus_01" }]), {
    studentIds: ["stu1", "stu2", "stu3"],
    classIds: ["cls_3A", "cls_5B"],
    grns: ["1188", "1201"],
    busIds: ["bus_01", "bus_02"],
  });
});

test("a child without a bus adds no busId; deleted children are left out", () => {
  assert.deepEqual(parentLinks([{ ...asha, busId: "" }, { ...ravi, deleted: true }, { id: "stu4", busId: null }]), {
    studentIds: ["stu1", "stu4"], classIds: ["cls_5B"], grns: ["1201"], busIds: [],
  });
  assert.deepEqual(parentLinks([]), { studentIds: [], classIds: [], grns: [], busIds: [] });
  assert.deepEqual(parentLinks(undefined).busIds, []);
});

test("linksEqual compares all four arrays (a missing busIds counts as empty)", () => {
  const next = parentLinks([asha]);
  assert.equal(linksEqual({ ...next, name: "Mrs Iyer" }, next), true);
  // a users doc written before busIds existed must be updated once the child rides a bus
  assert.equal(linksEqual({ studentIds: ["stu1"], classIds: ["cls_5B"], grns: ["1201"] }, next), false);
  assert.equal(linksEqual({ studentIds: ["stu1"], classIds: ["cls_5B"], grns: ["1201"] }, parentLinks([{ ...asha, busId: "" }])), true);
  assert.equal(linksEqual({ ...next, busIds: ["bus_02"] }, next), false);
});

test("moving a child to another bus, or off the bus, re-syncs the guardians", () => {
  assert.equal(linkFieldsChanged(asha, { ...asha, busId: "bus_02" }), true);
  assert.equal(linkFieldsChanged(asha, { ...asha, busId: undefined }), true);
  assert.equal(linkFieldsChanged({ ...asha, busId: undefined }, { ...asha, busId: "" }), false);
  assert.equal(linkFieldsChanged(asha, { ...asha, busStop: "Lajpat Nagar", name: "Asha K" }), false);
  assert.equal(linkFieldsChanged(asha, { ...asha, classId: "cls_6A" }), true);
  assert.equal(linkFieldsChanged(asha, { ...asha, deleted: true }), true);
  assert.equal(linkFieldsChanged(undefined, asha), true);
  assert.equal(linkFieldsChanged(asha, undefined), true);
});
