// Admission documents for parents (DATA_CONTRACT 13.13): the office uploads a student's documents on the dashboard
// (adm_documents/{studentId}.uploads, files in Storage schools/{sid}/admission-documents/{studentId}/{type}/{uuid}).
// Parents cannot read adm_documents, so onAdmissionDocsForParents copies the visible part to par_documents/{studentId}:
// every upload except the caste certificate (never shown to parents) and rejected files.

const LABELS = {
  photo: "Student photograph", birth: "Birth certificate", transfer: "Transfer certificate", marksheet: "Previous marksheet",
  parentId: "Parent ID proof", disability: "Disability certificate", medical: "Medical certificate",
};
const HIDDEN = new Set(["caste"]);
const ORDER = Object.keys(LABELS);

/** The parent copy of an adm_documents row (null when nothing is visible). */
function parentDocuments(studentId, row) {
  const uploads = row?.uploads && typeof row.uploads === "object" ? row.uploads : {};
  const docs = Object.entries(uploads)
    .filter(([type, u]) => LABELS[type] && !HIDDEN.has(type) && u && typeof u.path === "string" && u.path && u.status !== "rejected")
    .map(([type, u]) => ({
      type, label: LABELS[type], name: String(u.name ?? ""), path: u.path,
      uploadedAt: String(u.uploadedAt ?? ""), status: u.status === "verified" ? "verified" : "pending",
    }))
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  return docs.length ? { studentId, docs } : null;
}

module.exports = { parentDocuments, LABELS };
