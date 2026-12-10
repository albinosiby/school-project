// Pure rules of Settings (terms, grading bands, school/school sync). Data contract section 3.

/** `grades`: the classes (bare grades) the term is for; none = every grade (terms saved before terms had classes). */
type TermLike = { id: string; name: string; start: string; end: string; status?: string; grades?: string[] };
const ymd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");

/** Calendar days from start to end inclusive (0 when the dates are invalid or reversed). */
export function termDays(start: string, end: string) {
  if (!ymd(start) || !ymd(end) || end < start) return 0;
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 864e5) + 1;
}

/** Whether two terms are for at least one common grade (a term with no grades is for every grade). */
const shareGrade = (a: TermLike, b: TermLike) => !a.grades?.length || !b.grades?.length || a.grades.some((g) => b.grades!.includes(g));

/**
 * First problem with a term draft, or "": name required and unique, end after start, at least one class, and no
 * overlap with another term of the same classes (terms of different classes may run side by side, e.g. Term 1 for
 * LKG–10 and Semester 1 for 11–12).
 */
export function termError(t: TermLike, all: TermLike[]): string {
  const name = t.name.trim();
  if (!name) return "Term name is required";
  if (!ymd(t.start) || !ymd(t.end) || t.end <= t.start) return "Pick a start and an end date after it";
  if (t.grades && !t.grades.length) return "Choose the classes this term is for";
  const others = all.filter((x) => x.id !== t.id);
  if (others.some((x) => x.name.trim().toLowerCase() === name.toLowerCase())) return "Another term already has this name";
  const clash = others.find((x) => ymd(x.start) && ymd(x.end) && x.start <= t.end && x.end >= t.start && shareGrade(t, x));
  if (clash) return `Dates overlap ${clash.name}${clash.grades?.length ? ` for ${t.grades?.length ? clash.grades.filter((g) => t.grades!.includes(g)).map((g) => `Grade ${g}`).join(", ") : "the same classes"}` : ""}`;
  return "";
}

type BandLike = { id: string; grade: string; min: number; point: number };
/** Grading bands: whole numbers 0–100, and a higher grade (more points) needs a strictly higher minimum. "" when valid. */
export function bandsError(bands: BandLike[]): string {
  if (bands.some((b) => !Number.isInteger(b.min) || b.min < 0 || b.min > 100)) return "Minimum percentages must be whole numbers from 0 to 100";
  const sorted = [...bands].sort((a, b) => b.point - a.point);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.min >= sorted[i - 1]!.min) return `${sorted[i - 1]!.grade} must need a higher percentage than ${sorted[i]!.grade}`;
  }
  return "";
}

type School = { name?: string; short?: string; affiliation?: string; term?: string; academicYear?: string; city?: string };
/** The school/school fields that change (empty values never overwrite a stored one); null when nothing changes. */
export function schoolPatch(cur: School | undefined, next: School): School | null {
  const out: School = {};
  for (const [k, v] of Object.entries(next) as [keyof School, string | undefined][]) {
    if (typeof v !== "string" || !v.trim()) continue;
    if ((cur?.[k] ?? "") !== v.trim()) out[k] = v.trim();
  }
  return Object.keys(out).length ? out : null;
}
