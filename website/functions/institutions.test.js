const { test } = require("node:test");
const assert = require("node:assert/strict");
const { _test: { badgeOf, listInstitutions } } = require("./institutions");

test("badgeOf keeps only the public fields and needs a name", () => {
  assert.equal(badgeOf("s1", { name: "  " }), null);
  assert.deepEqual(badgeOf("s1", { name: " GIS ", city: "Kochi", board: "CBSE", secret: "x", logoUrl: 5 }),
    { id: "s1", name: "GIS", short: "", city: "Kochi", board: "CBSE", affiliation: "", logoUrl: "" });
});

test("listInstitutions skips suspended and unnamed schools and sorts by name", async () => {
  const docs = { "schools/a/school/school": { name: "Zeta School" }, "schools/b/school/school": { name: "Alpha School" },
    "schools/c/school/school": { name: "Suspended School" }, "platform_schools/c": { status: "suspended" }, "platform_schools/a": { status: "active" } };
  const snap = (path) => ({ id: path.split("/")[1], exists: path in docs, data: () => docs[path], get: (k) => docs[path]?.[k] });
  const ref = (path) => ({ path, id: path.split("/").pop(), collection: (c) => ({ doc: (d) => ref(`${path}/${c}/${d}`) }) });
  const db = {
    collection: (c) => ({ listDocuments: async () => ["a", "b", "c", "d"].map((id) => ref(`${c}/${id}`)), doc: (id) => ref(`${c}/${id}`) }),
    getAll: async (...refs) => refs.map((r) => ({ ...snap(r.path), id: r.path.startsWith("platform") ? r.id : r.path.split("/")[1] })),
  };
  const list = await listInstitutions(db);
  assert.deepEqual(list.map((s) => s.id), ["b", "a"]);
});
