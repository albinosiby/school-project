// Public institution directory for the sign-in screens of the mobile apps (parent app: choose the school, then sign in).
// Nobody is signed in yet, so the apps cannot read schools/** (rules: members only). This callable returns the public
// badge of every active school: id, name, short name, city, board, affiliation and logo. Suspended schools
// (platform_schools/{id}.status == "suspended") and schools without a name are left out. Nothing else is exposed.
const { onCall } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");

const str = (v) => (typeof v === "string" ? v.trim() : "");

/** The public badge of a school from its school/school doc, or null when it has no name. */
function badgeOf(id, d) {
  const name = str(d?.name);
  if (!name) return null;
  return { id, name, short: str(d.short), city: str(d.city), board: str(d.board), affiliation: str(d.affiliation), logoUrl: str(d.logoUrl) };
}

async function listInstitutions(db) {
  const refs = await db.collection("schools").listDocuments();
  if (!refs.length) return [];
  const [badges, platform] = await Promise.all([
    db.getAll(...refs.map((r) => r.collection("school").doc("school"))),
    db.getAll(...refs.map((r) => db.collection("platform_schools").doc(r.id))),
  ]);
  const suspended = new Set(platform.filter((p) => p.exists && p.get("status") === "suspended").map((p) => p.id));
  return refs
    .map((r, i) => (suspended.has(r.id) || !badges[i].exists ? null : badgeOf(r.id, badges[i].data())))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

exports.listInstitutions = onCall({ timeoutSeconds: 30, concurrency: 20 }, async () => ({ institutions: await listInstitutions(getFirestore()) }));
exports._test = { badgeOf, listInstitutions };
