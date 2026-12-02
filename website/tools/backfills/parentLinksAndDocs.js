// One-time backfill (2026-12-02) for data that existed before these functions were deployed:
//   1. users/{parentUid}.busIds (+ studentIds/classIds/grns), as onStudentWritten keeps them (DATA_CONTRACT 14.10)
//   2. par_documents/{studentId} from adm_documents, as onAdmissionDocsForParents writes it (13.13, never the caste certificate)
// Uses the functions' own helpers, so the result is exactly what the triggers would write.
//   node tools/backfills/parentLinksAndDocs.js <schoolId>            dry run: counts only, writes nothing
//   node tools/backfills/parentLinksAndDocs.js <schoolId> --apply    writes
// Auth: an OAuth access token of an account with Firestore access, e.g. ACCESS_TOKEN=$(gcloud auth print-access-token).
const path = require("node:path");
const fn = path.join(__dirname, "../../functions");
const { parentLinks, linksEqual } = require(path.join(fn, "parentLinks"));
const { parentDocuments } = require(path.join(fn, "admissionDocsForParents"));

const [sid, flag] = process.argv.slice(2);
const apply = flag === "--apply";
const token = process.env.ACCESS_TOKEN;
if (!sid || !token) { console.error("usage: ACCESS_TOKEN=... node parentLinksAndDocs.js <schoolId> [--apply]"); process.exit(1); }
const BASE = `https://firestore.googleapis.com/v1/projects/${process.env.PROJECT_ID ?? "school-admin-tatos-2610"}/databases/(default)/documents`;
const now = new Date().toISOString();

// Firestore REST value <-> plain JS
const fromValue = (v) => {
  if (v == null) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields ?? {});
  return null;
};
const fromFields = (f) => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, fromValue(v)]));
const toValue = (x) => {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === "string") return { stringValue: x };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, toValue(v)])) } };
};
async function call(url, init = {}) {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  if (r.status === 404) return null;
  const body = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${body.error?.message ?? ""} (${url.slice(BASE.length)})`);
  return body;
}
async function list(col) {
  const out = [];
  let page = "";
  do {
    const r = await call(`${BASE}/${col}?pageSize=300${page ? `&pageToken=${page}` : ""}`);
    for (const d of r?.documents ?? []) out.push({ id: d.name.split("/").pop(), data: fromFields(d.fields) });
    page = r?.nextPageToken ?? "";
  } while (page);
  return out;
}
const get = async (p) => { const d = await call(`${BASE}/${p}`); return d ? fromFields(d.fields) : null; };
const patch = (p, data) => call(`${BASE}/${p}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&")}`, {
  method: "PATCH", body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }),
});
const put = (p, data) => call(`${BASE}/${p}`, { method: "PATCH", body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }) });
const del = (p) => call(`${BASE}/${p}`, { method: "DELETE" });
const S = `schools/${sid}`;

(async () => {
  // ---- 1. parent link arrays ------------------------------------------------------------------------------------------
  const students = (await list(`${S}/students`)).map((d) => ({ ...d.data, id: d.id }));
  const kidsOf = new Map();
  for (const s of students) for (const uid of s.guardianUids ?? []) {
    if (typeof uid === "string" && uid && !uid.includes("/")) (kidsOf.get(uid) ?? kidsOf.set(uid, []).get(uid)).push(s);
  }
  let parents = 0, linkWrites = 0, withBus = 0;
  for (const [uid, kids] of kidsOf) {
    const u = await get(`users/${uid}`);
    if (!u || u.schoolId !== sid || u.role !== "parent") continue;
    parents++;
    const next = parentLinks(kids);
    if (next.busIds.length) withBus++;
    if (linksEqual(u, next)) continue;
    linkWrites++;
    if (apply) await patch(`users/${uid}`, { ...next, updatedAt: now, updatedBy: "backfill" });
  }
  console.log(`parents: ${parents} linked logins, ${withBus} with a bus, ${linkWrites} to update`);

  // ---- 2. parent copies of admission documents ----------------------------------------------------------------------
  const rows = await list(`${S}/adm_documents`);
  let docWrites = 0, docDeletes = 0, files = 0;
  for (const r of rows) {
    const ref = `${S}/par_documents/${r.id}`;
    const copy = parentDocuments(r.id, r.data);
    const old = await get(ref);
    if (!copy) {
      if (old) { docDeletes++; if (apply) await del(ref); }
      continue;
    }
    files += copy.docs.length;
    if (JSON.stringify(old?.docs ?? null) === JSON.stringify(copy.docs)) continue;
    docWrites++;
    if (apply) await put(ref, { ...copy, updatedAt: now });
  }
  console.log(`documents: ${rows.length} students with admission records, ${files} visible files, ${docWrites} copies to write, ${docDeletes} to delete`);
  console.log(apply ? "applied" : "dry run: nothing written (add --apply)");
})().catch((e) => { console.error(e.message); process.exit(1); });
