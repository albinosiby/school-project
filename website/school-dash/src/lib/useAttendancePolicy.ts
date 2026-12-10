"use client";

import { attendanceByGrade, minimumAttendance, minimumAttendanceFor, type AttendancePolicy } from "./attendancePolicy";
import { useCollection } from "./useCollection";

export function useAttendancePolicy() {
  const settings = useCollection<AttendancePolicy>("set_config");
  const policy = settings.rows.find((row) => row.id === "attendance_policy");
  return {
    /** the school default */
    minimumPercent: minimumAttendance(policy?.minimumPercent),
    /** the minimum for a grade ("8", "Grade 8"): its override, else the school default */
    minimumFor: (grade?: string | null) => minimumAttendanceFor(policy, grade),
    /** some grade has its own minimum */
    perGrade: Object.keys(attendanceByGrade(policy?.byGrade)).length > 0,
    ready: settings.ready, error: settings.error,
  };
}
