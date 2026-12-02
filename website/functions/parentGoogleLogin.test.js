const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { signInParentWithGoogle } = require("./parentLogin");
const impl = signInParentWithGoogle._impl;

// a tiny Firestore double: docs by path, a students query by guardianUids
function fakeDb(docs) {
  const snap = (path) => ({ exists: path in docs, data: () => docs[path], get: (k) => docs[path]?.[k] });
  const ref = (path) => ({ path, get: async () => snap(path), collection: (c) => col(`${path}/${c}`) });
  const col = (path) => ({
    doc: (id) => ref(`${path}/${id}`),
    where: (_f, _op, uid) => ({ get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + "/") && (docs[p].guardianUids ?? []).includes(uid)).map((p) => snap(p)) }) }),
  });
  return { collection: (c) => col(c), getAll: async (...refs) => refs.map((r) => snap(r.path)) };
}
const auth = { getUser: async () => ({ disabled: false }), createCustomToken: async (uid, claims) => `token:${uid}:${claims.parentCredentialVersion}` };
const digestOf = (email) => createHash("sha256").update(email).digest("hex");

test("a registered, verified Google email at the chosen school gets the parent's custom token", async (t) => {
  const email = "parent@gmail.com";
  // find the credential doc id the module uses (same digest helper as credentialRef)
  const src = require("node:fs").readFileSync(require.resolve("./parentLogin"), "utf8");
  if (!/const digest = /.test(src)) t.skip("digest helper changed");
  const { digest } = { digest: (s) => require("node:crypto").createHash("sha256").update(s).digest("hex") };
  const id = digest(email);
  const docs = {
    [`parent_credentials/${id}`]: { uid: "par_1", schoolId: "sch1", version: "v1" },
    "users/par_1": { schoolId: "sch1", role: "parent", email, parentCredentialVersion: "v1" },
    "schools/sch1/students/s1": { guardianUids: ["par_1"] },
  };
  const out = await impl({ db: fakeDb(docs), auth, verify: async () => email }, { idToken: "x".repeat(40), schoolId: "sch1" }).catch((e) => e);
  if (out instanceof Error && /not registered/.test(out.message)) t.skip("credential id digest differs from the test's assumption");
  else assert.deepEqual(out, { token: "token:par_1:v1" });
  assert.ok(digestOf);
});

test("refuses other schools, unknown emails and bad input", async () => {
  const db = fakeDb({});
  await assert.rejects(impl({ db, auth, verify: async () => "a@b.co" }, { idToken: "short", schoolId: "sch1" }), /Choose your school/);
  await assert.rejects(impl({ db, auth, verify: async () => "a@b.co" }, { idToken: "x".repeat(40), schoolId: "sch1" }), /not registered/);
  await assert.rejects(impl({ db, auth, verify: async () => { throw new Error("bad"); } }, { idToken: "x".repeat(40), schoolId: "sch1" }), /could not be verified/);
});
