// Role policies and salary (DATA_CONTRACT §19). A "role" is the staff member's designation (staff.designation, e.g.
// "Electrician"); its doc id is roleSlug(designation).
//   schools/{sid}/set_role_policies/{slug}   check-in / check-out time and leave quota per type (admin writes, staff never read)
//   staff_payroll/{sid}/roles/{slug}         base monthly salary in paise (server only, via manageStaffPayroll)
//   staff_payroll/{sid}/employees/{staffId}  .increments[] personal increments, .nextIncrementOn (server only)
// Each person sees only their own result, projected into staff_self/{staffId} (staffSelf.js).
const { HttpsError } = require("firebase-functions/v2/https");

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_INCREMENTS = 200;
const MAX_RUPEES = 99_999_999;

/** "Bus Attendant" -> "bus-attendant"; "" when the designation has no letters or digits. */
function roleSlug(designation) {
  return text(designation, 100).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

/** The designation a staff doc belongs to: profile designation, else the legacy role label. */
function designationOf(member) {
  return text(member?.designation, 100) || text(member?.role, 100);
}

/** Bus crew (tr_crew.role) → the designation their staff profile must have (staffProfiles.js allowedRole). */
const crewDesignation = (role) => (role === "attendant" ? "Bus Attendant" : "Driver");

const validDay = (value) => {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value;
};

/** set_role_policies doc → { checkIn, checkOut } ("" when the role has no time). */
function roleTiming(policy) {
  const pick = (v) => (typeof v === "string" && HHMM.test(v) ? v : "");
  return { checkIn: pick(policy?.checkIn), checkOut: pick(policy?.checkOut) };
}

/** set_role_policies doc → { [leaveTypeId]: whole days 0–365 }, dropping anything malformed. */
function roleLeaveQuota(policy) {
  const out = {};
  const quota = policy?.leaveQuota;
  if (!quota || typeof quota !== "object" || Array.isArray(quota)) return out;
  for (const [key, value] of Object.entries(quota).slice(0, 40)) {
    if (!/^[A-Za-z0-9 _-]{1,40}$/.test(key)) continue;
    if (Number.isInteger(value) && value >= 0 && value <= 365) out[key] = value;
  }
  return out;
}

/** The time a person is late after: their role's check-in time, else the fallback (school or transport policy). */
function effectiveCheckIn(timing, fallback) {
  return timing?.checkIn && HHMM.test(timing.checkIn) ? timing.checkIn : fallback;
}

/** A leave type's yearly total for this person: the role quota for that type id when set, else the policy total. */
function effectiveLeaveTotal(type, quota) {
  return quota && Number.isInteger(quota[type?.id]) ? quota[type.id] : Number(type?.total) || 0;
}

const liveIncrements = (increments) => (Array.isArray(increments) ? increments : [])
  .filter((i) => i && i.cancelled !== true && Number.isInteger(i.amountPaise) && validDay(i.effectiveFrom));

/**
 * Current monthly salary = role base + every personal increment effective on or before `today` (cancelled ones never
 * count). `basePaise` null = the role has no base salary yet → monthlyPaise null.
 */
function salaryState({ basePaise = null, increments = [], today }) {
  const live = liveIncrements(increments);
  const effective = live.filter((i) => i.effectiveFrom <= today)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || String(a.at ?? "").localeCompare(String(b.at ?? "")));
  const incrementsPaise = effective.reduce((sum, i) => sum + i.amountPaise, 0);
  const pending = live.filter((i) => i.effectiveFrom > today).map((i) => i.effectiveFrom).sort();
  const last = effective.at(-1);
  return {
    basePaise: Number.isInteger(basePaise) ? basePaise : null,
    incrementsPaise,
    monthlyPaise: Number.isInteger(basePaise) ? basePaise + incrementsPaise : null,
    lastIncrement: last ? { amountPaise: last.amountPaise, effectiveFrom: last.effectiveFrom } : null,
    nextIncrementOn: pending[0] ?? null,
  };
}

/** What staff_self carries about the person's role: timing, leave quota and their own salary (never the role table). */
function selfRoleFields({ policy = null, basePaise = null, increments = [], today }) {
  const s = salaryState({ basePaise, increments, today });
  return {
    timing: roleTiming(policy),
    leaveQuota: roleLeaveQuota(policy),
    salary: s.monthlyPaise === null ? null : { monthlyPaise: s.monthlyPaise, asOf: today, lastIncrement: s.lastIncrement },
  };
}

/** "15000", "-2,000.50", "−500" → signed paise; throws on anything else. */
function signedPaise(value, label, { allowNegative = true, allowZero = false } = {}) {
  const raw = (typeof value === "number" ? String(value) : text(value, 20)).replace(/[,\s₹]/g, "").replace(/^−/, "-");
  const m = /^(-?)(\d{1,8})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!m || (m[1] && !allowNegative)) throw new HttpsError("invalid-argument", `Enter a valid ${label} in rupees with up to two decimal places.`);
  const paise = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  if (Number(m[2]) > MAX_RUPEES || (!allowZero && paise === 0)) throw new HttpsError("invalid-argument", `Enter a valid ${label}.`);
  return m[1] ? -paise : paise;
}

const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Validates an "add increment" request → the increment record (without id / by / at). */
function incrementInput(input, today) {
  const amountPaise = signedPaise(input?.amount, "increment amount");
  const effectiveFrom = text(input?.effectiveFrom, 10);
  if (!validDay(effectiveFrom) || effectiveFrom < "2000-01-01" || effectiveFrom > addDays(today, 730)) {
    throw new HttpsError("invalid-argument", "Choose a valid effective date (at most two years ahead).");
  }
  const note = text(input?.note, 300);
  if (typeof input?.note === "string" && input.note.trim().length > 300) throw new HttpsError("invalid-argument", "Use at most 300 characters for the note.");
  return { amountPaise, effectiveFrom, note };
}

/** Adds an increment to the history (never removes one). */
function addIncrement(increments, record) {
  const list = Array.isArray(increments) ? increments : [];
  if (list.length >= MAX_INCREMENTS) throw new HttpsError("resource-exhausted", "This staff member has too many salary entries.");
  return [...list, record];
}

/** Marks a future increment cancelled; an increment already in effect stays and needs a correcting entry. */
function cancelIncrement(increments, id, today, by) {
  const list = Array.isArray(increments) ? increments : [];
  const found = list.find((i) => i?.id === id);
  if (!found) throw new HttpsError("not-found", "This salary entry could not be found.");
  if (found.cancelled === true) return list;
  if (!(found.effectiveFrom > today)) {
    throw new HttpsError("failed-precondition", "This increment is already in effect. Add a correcting entry instead.");
  }
  return list.map((i) => (i === found ? { ...i, cancelled: true, cancelledBy: by.uid, cancelledByName: by.name, cancelledAt: by.at } : i));
}

/** An increment as the dashboard sees it. */
const incrementView = (i) => ({
  id: text(i?.id, 80), amountPaise: Number(i?.amountPaise) || 0, effectiveFrom: text(i?.effectiveFrom, 10), note: text(i?.note, 300),
  byName: text(i?.byName, 120), at: text(i?.at, 40), cancelled: i?.cancelled === true, cancelledByName: text(i?.cancelledByName, 120),
  cancelledAt: text(i?.cancelledAt, 40),
});

/** Validates the dashboard's role salary table: [{ designation, baseSalary: "15000" | "" }] → [{ slug, designation, basePaise | null }]. */
function roleSalaryInput(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new HttpsError("invalid-argument", "Send between 1 and 100 roles.");
  const seen = new Set();
  return rows.map((row) => {
    const designation = text(row?.designation, 100);
    const slug = roleSlug(designation);
    if (!slug) throw new HttpsError("invalid-argument", "Every role needs a designation.");
    if (seen.has(slug)) throw new HttpsError("invalid-argument", `${designation} appears twice.`);
    seen.add(slug);
    const raw = typeof row?.baseSalary === "number" ? String(row.baseSalary) : text(row?.baseSalary, 20);
    const basePaise = raw === "" ? null : signedPaise(raw, `base salary for ${designation}`, { allowNegative: false, allowZero: true });
    return { slug, designation, basePaise };
  });
}

module.exports = {
  roleSlug, designationOf, crewDesignation, roleTiming, roleLeaveQuota, effectiveCheckIn, effectiveLeaveTotal, salaryState,
  selfRoleFields, signedPaise, incrementInput, addIncrement, cancelIncrement, incrementView, roleSalaryInput, validDay, MAX_INCREMENTS,
};
