"use client";
// The one decision path for crew leave (contract 14.5, 14.12): Transport > Leaves, Staff & HR > Leave requests and the
// Approvals inbox all call decideCrewLeave / saveCover, so every entry point writes the same fields:
// - the leave: status + decidedBy / decidedAt / decisionNote (removed, never "", when reopened: the apps read them optional);
// - tr_crew: approving a leave that covers today marks the crew member "On leave"; undoing that approval puts them back to Active;
// - tr_covers/cov_{leaveId}: the replacement (optional on approval); rejecting or reopening cancels it.
import { useMemo } from "react";
import { deleteField, writeBatch, type WriteBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useCollection } from "@/lib/useCollection";
import { todayIso } from "@/features/ops/shared";
import { schoolDoc, stamp } from "./shared";
import { leaveCovers } from "./logic";
import { coverBody, coverId, coverOf } from "./crewLeaveLogic";
import type { Bus, Crew, CrewCover, CrewLeave, LeaveStatus } from "./types";

export type CrewLeaveData = { leaves: CrewLeave[]; crew: Crew[]; buses: Bus[]; covers: CrewCover[]; ready: boolean };
export function useCrewLeaveData(enabled = true): CrewLeaveData {
  const leaves = useCollection<CrewLeave>("tr_crew_leaves", enabled), crew = useCollection<Crew>("tr_crew", enabled);
  const buses = useCollection<Bus>("tr_buses", enabled), covers = useCollection<CrewCover>("tr_covers", enabled);
  const ready = leaves.ready && crew.ready && buses.ready && covers.ready;
  return useMemo(() => ({ leaves: leaves.rows, crew: crew.rows, buses: buses.rows, covers: covers.rows, ready }), [leaves.rows, crew.rows, buses.rows, covers.rows, ready]);
}
type Ctx = Pick<CrewLeaveData, "crew" | "buses" | "covers">;

/** coverCrewId: "" removes the replacement (cancelled, so the functions give the bus back); an id assigns / changes it. */
function writeCover(batch: WriteBatch, l: CrewLeave, coverCrewId: string, ctx: Ctx) {
  const cur = coverOf(ctx.covers, l.id);
  if (!coverCrewId) { if (cur) batch.update(schoolDoc("tr_covers", cur.id), { status: "cancelled", ...stamp() }); return; }
  if (cur?.coverCrewId === coverCrewId) return;
  const who = ctx.crew.find((c) => c.id === coverCrewId);
  if (!who) throw new Error("The replacement is no longer in the crew list");
  batch.set(schoolDoc("tr_covers", coverId(l.id)), coverBody(l, who, ctx, auth.currentUser?.uid ?? ""));
}

/**
 * Decide a crew leave. `coverCrewId` (approvals only): undefined leaves any replacement as it is, "" removes it, an id
 * assigns that crew member. Rejecting or reopening cancels a standing replacement.
 */
export async function decideCrewLeave(l: CrewLeave, status: LeaveStatus, opts: { note?: string; coverCrewId?: string; ctx: Ctx }) {
  const { ctx } = opts, note = opts.note?.trim() ?? "";
  const batch = writeBatch(db); const st = stamp(); const pending = status === "Pending";
  batch.update(schoolDoc("tr_crew_leaves", l.id), pending
    ? { status, decidedBy: deleteField(), decidedAt: deleteField(), decisionNote: deleteField(), ...st }
    : { status, decidedBy: auth.currentUser?.uid ?? "", decidedAt: new Date().toISOString(), decisionNote: note ? note : deleteField(), ...st });
  const today = todayIso(); const c = ctx.crew.find((x) => x.id === l.crewId);
  if (status === "Approved" && c && leaveCovers(l, today)) batch.update(schoolDoc("tr_crew", c.id), { status: "On leave", leaveFrom: l.from, leaveTo: l.to || l.from, leaveReason: `${l.type}${l.reason ? `: ${l.reason}` : ""}`, ...st });
  // undoing an approval that set the crew member On leave puts them back to Active
  else if (status !== "Approved" && l.status === "Approved" && c?.status === "On leave" && c.leaveFrom === l.from && c.leaveTo === (l.to || l.from))
    batch.update(schoolDoc("tr_crew", c.id), { status: "Active", leaveFrom: "", leaveTo: "", leaveReason: "", ...st });
  if (status === "Approved") { if (opts.coverCrewId !== undefined) writeCover(batch, l, opts.coverCrewId, ctx); }
  else writeCover(batch, l, "", ctx);
  await batch.commit();
}

/** Assign / change / remove ("") the replacement of an approved crew leave. */
export async function saveCover(l: CrewLeave, coverCrewId: string, ctx: Ctx) {
  const batch = writeBatch(db);
  writeCover(batch, l, coverCrewId, ctx);
  await batch.commit();
}
