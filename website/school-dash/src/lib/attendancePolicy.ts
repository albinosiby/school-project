/** School-wide attendance warning policy; this is the sole default. */
export const DEFAULT_MINIMUM_ATTENDANCE = 75;
/**
 * set_config/attendance_policy. `minimumPercent` is the school default; `byGrade` optionally overrides it per grade,
 * keyed by the bare grade of `classes.grade` ("8", "LKG", "11"). mobileSync publishes both to school/mobile
 * (minimumAttendance, minimumAttendanceByGrade) for the teacher and parent apps.
 */
export type AttendancePolicy = { id: string; minimumPercent?: number; byGrade?: Record<string, number> };

const isPercent = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

export function minimumAttendance(value: unknown): number {
  return isPercent(value) ? value : DEFAULT_MINIMUM_ATTENDANCE;
}

/** "Grade 8" / " 8 " -> "8"; the key of `byGrade`. */
export const attendanceGradeKey = (grade: unknown) => String(grade ?? "").trim().replace(/^grade\s+/i, "").trim();

/** The valid per-grade overrides of a policy doc (anything not a 0–100 number is dropped). */
export function attendanceByGrade(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [grade, percent] of Object.entries(value as Record<string, unknown>)) {
    const key = attendanceGradeKey(grade);
    if (key && isPercent(percent)) out[key] = percent;
  }
  return out;
}

/** The minimum for a grade: its override, else the school default. */
export function minimumAttendanceFor(policy: { minimumPercent?: unknown; byGrade?: unknown } | null | undefined, grade?: unknown): number {
  const key = attendanceGradeKey(grade);
  const byGrade = attendanceByGrade(policy?.byGrade);
  return key && key in byGrade ? byGrade[key]! : minimumAttendance(policy?.minimumPercent);
}

export function attendanceThresholdInput(input: string): number | undefined {
  const text = input.trim();
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined;
}
