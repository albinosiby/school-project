const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parentDocuments } = require("./admissionDocsForParents");

const up = (type, status = "verified") => ({ path: `schools/S/admission-documents/stu1/${type}/u-${type}`, name: `${type}.pdf`, uploadedAt: "2026-11-01T10:00:00Z", status });

test("copies the visible uploads in checklist order", () => {
  const row = { expected: ["photo", "birth"], uploads: { birth: up("birth", "pending"), photo: up("photo") } };
  assert.deepEqual(parentDocuments("stu1", row), {
    studentId: "stu1",
    docs: [
      { type: "photo", label: "Student photograph", name: "photo.pdf", path: up("photo").path, uploadedAt: "2026-11-01T10:00:00Z", status: "verified" },
      { type: "birth", label: "Birth certificate", name: "birth.pdf", path: up("birth").path, uploadedAt: "2026-11-01T10:00:00Z", status: "pending" },
    ],
  });
});

test("never copies the caste certificate, rejected files or unknown types", () => {
  const row = { uploads: { caste: up("caste"), marksheet: up("marksheet", "rejected"), other: up("other"), medical: up("medical") } };
  assert.deepEqual(parentDocuments("stu1", row).docs.map((d) => d.type), ["medical"]);
});

test("nothing visible gives null", () => {
  assert.equal(parentDocuments("stu1", { uploads: { caste: up("caste") } }), null);
  assert.equal(parentDocuments("stu1", undefined), null);
  assert.equal(parentDocuments("stu1", { uploads: { birth: { name: "x" } } }), null);
});
