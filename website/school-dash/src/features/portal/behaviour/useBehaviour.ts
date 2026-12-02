"use client";
// The teacher's own conduct records (`cl_behaviour`) and badge catalogue (`cl_badges` merged over the built-in badges),
// plus the teaching data (classes, rosters) the behaviour pages need.
import { useCallback, useMemo } from "react";
import { useCollection } from "@/lib/useCollection";
import { classRoster, useTeachingData } from "../teaching";
import { badgeCatalogue, ownLogs, type Badge, type BehaviourLog, type Student } from "./logic";

export function useBehaviour() {
  const data = useTeachingData();
  const mine = [["teacherId", "==", data.staffId]] as const;
  const logs = useCollection<BehaviourLog>("cl_behaviour", data.teaching, mine);
  const badgeRows = useCollection<Badge>("cl_badges", data.teaching, mine);
  const rows = useMemo(() => ownLogs(logs.rows, data.staffId), [logs.rows, data.staffId]);
  const badges = useMemo(() => badgeCatalogue(badgeRows.rows, data.staffId), [badgeRows.rows, data.staffId]);
  const { students } = data;
  const studentOf = useCallback((id: string) => students.find((s) => s.id === id) as Student | undefined, [students]);
  const rosterOf = useCallback((classId: string) => classRoster(students, classId) as Student[], [students]);
  /** the class teacher's own class first, else the first class taught */
  const homeClass = data.classes.find((c) => c.classTeacherId === data.staffId && data.classIds.includes(c.id))?.id ?? data.classIds[0] ?? "";
  return { data, logs, badgeStore: badgeRows, rows, badges, studentOf, rosterOf, homeClass, ready: data.ready && logs.ready && badgeRows.ready };
}
