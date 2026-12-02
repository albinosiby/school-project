"use client";
// The medical `student_leaves` of the teacher's classes and the teacher's private "asked to clarify" overlay
// (`att_slip_state`), as the teacher app's MedicalSlipsAdapter / StudentLeavesAdapter read them.
import { useMemo } from "react";
import { useCollection, type CollectionFilter } from "@/lib/useCollection";
import { useTeachingData } from "../teaching";
import { medicalSlips, pendingStudents, type LeaveDoc, type SlipState } from "./logic";

/** Firestore `in` takes at most 30 values; teachers may read student_leaves whole, so a longer list reads them all */
const classFilter = (ids: string[]): CollectionFilter[] => (ids.length && ids.length <= 30 ? [["classId", "in", ids]] : []);

export function useMedicalSlips() {
  const data = useTeachingData();
  const filters = useMemo(() => classFilter(data.classIds), [data.classIds]);
  const leaves = useCollection<LeaveDoc>("student_leaves", data.teaching && data.classIds.length > 0, filters);
  const state = useCollection<SlipState>("att_slip_state", data.teaching, [["teacherId", "==", data.staffId]]);
  const slips = useMemo(() => medicalSlips(leaves.rows, data.classIds, state.rows, data.staffId), [leaves.rows, data.classIds, state.rows, data.staffId]);
  const ready = data.ready && (!data.classIds.length || leaves.ready) && state.ready;
  return { data, leaves, state, slips, ready };
}

/** students of one class with a medical slip waiting for review (the attendance trends flag) */
export function usePendingMedical(classId: string, enabled = true) {
  const rows = useCollection<LeaveDoc>("student_leaves", enabled && !!classId, [["classId", "==", classId]]);
  return useMemo(() => pendingStudents(medicalSlips(rows.rows, [classId])), [rows.rows, classId]);
}
