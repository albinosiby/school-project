// users/{uid} link arrays of a parent login (DATA_CONTRACT 13.1 and 14.10). The rules cannot loop over a parent's
// children, so the onStudentWritten function keeps one flat array per lookup the rules need:
//   studentIds (par_* by student), classIds (classes, periods), grns (fee records), busIds (tr_live/{busId}, live bus GPS).
// Pure helpers so they can be unit tested without Firestore.

const LINK_KEYS = ["studentIds", "classIds", "grns", "busIds"];

const uniqStr = (a) => [...new Set(a.filter((x) => typeof x === "string" && x))].sort();

/**
 * The link arrays for these students (the guardian's children). Deleted students are left out.
 * @param {Array<{id: string, classId?: string, grn?: string|number, busId?: string, deleted?: boolean}>} kids
 */
function parentLinks(kids) {
  const live = (Array.isArray(kids) ? kids : []).filter((k) => k && k.deleted !== true);
  return {
    studentIds: uniqStr(live.map((k) => k.id)),
    classIds: uniqStr(live.map((k) => k.classId)),
    grns: uniqStr(live.map((k) => (k.grn == null ? null : String(k.grn)))),
    busIds: uniqStr(live.map((k) => k.busId)),
  };
}

/** true when the users doc `current` (plain object) already holds exactly `next` */
function linksEqual(current, next) {
  return LINK_KEYS.every((k) => JSON.stringify(current?.[k] ?? []) === JSON.stringify(next[k]));
}

/** a students write that can change a guardian's link arrays (class, GRN, bus, deletion) */
function linkFieldsChanged(before, after) {
  if (!before || !after) return true;
  return before.classId !== after.classId || before.grn !== after.grn || (before.busId ?? "") !== (after.busId ?? "")
    || (before.deleted === true) !== (after.deleted === true);
}

module.exports = { LINK_KEYS, parentLinks, linksEqual, linkFieldsChanged };
