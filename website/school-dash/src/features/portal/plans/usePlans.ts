"use client";
// The teacher's own lesson plans (`ls_plans`, teacher-private) plus what the editor needs from the teaching data: the
// classes and subjects taught, the own timetable (session date suggestions) and the school bells (period labels).
import { useMemo } from "react";
import { useCollection } from "@/lib/useCollection";
import { bellSlots, useTeachingData } from "../teaching";
import { bellSlotsOf, ownPlans, type PlanDoc } from "./logic";

export function usePlans() {
  const data = useTeachingData();
  const store = useCollection<PlanDoc>("ls_plans", data.teaching, [["teacherId", "==", data.staffId]]);
  const plans = useMemo(() => ownPlans(store.rows, data.staffId), [store.rows, data.staffId]);
  const bells = useMemo(() => bellSlotsOf(bellSlots(data.policy)), [data.policy]);
  /** classes the teacher teaches a subject in (the editor's class picker) */
  const classes = data.classIds.filter((id) => data.subjectsFor(id).length > 0);
  return { data, store, plans, bells, classes, ready: data.ready && store.ready };
}
