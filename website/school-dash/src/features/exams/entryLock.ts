// The last date for marks entry (DATA_CONTRACT section 20.1). An exam (`exm_cycles.entryCloseDate`, "YYYY-MM-DD")
// may carry one; each of its papers then holds `entryClosesAt`, the end of that day. After it a teacher can no longer
// write marks for the paper, unless the office has unlocked it for them: `entryUnlocks[staffId]` is the time that
// teacher's unlock runs to. A teacher asks for one with an `exm_unlock_requests` row; the principal decides it in
// the Approvals inbox (the manageExamination action "entryUnlock").
import type { Paper } from "./types";

type Stamp = { toMillis?: () => number; seconds?: number } | string | number | null | undefined;
/** A stored time (Firestore timestamp, ISO string or milliseconds) as milliseconds; 0 when there is none. */
export const stampMs = (v: Stamp): number => {
  if (!v) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "string") { const t = Date.parse(v); return Number.isNaN(t) ? 0 : t; }
  return typeof v.toMillis === "function" ? v.toMillis() : typeof v.seconds === "number" ? v.seconds * 1000 : 0;
};
/** The end of the last date for marks entry, school time (IST), in milliseconds. */
export const entryCloseMs = (date: string) => Date.parse(`${date}T23:59:59+05:30`);

export type EntryLockPaper = Pick<Paper, "entryClosesAt" | "entryUnlocks">;
/** The last date for marks entry has passed for this paper. */
export const entryClosed = (paper: EntryLockPaper | undefined, now: number) => { const at = stampMs(paper?.entryClosesAt); return at > 0 && now > at; };
/** Until when this teacher's unlock of the paper runs (0 = none, or it has run out). */
export const entryUnlockedUntil = (paper: EntryLockPaper | undefined, staffId: string, now: number) => { const until = stampMs(paper?.entryUnlocks?.[staffId]); return until > now ? until : 0; };
/** This teacher can no longer enter marks for the paper: the last date has passed and no unlock is running. */
export const entryLockedFor = (paper: EntryLockPaper | undefined, staffId: string, now: number) => entryClosed(paper, now) && !entryUnlockedUntil(paper, staffId, now);

/** A teacher's request to enter marks after the last date (`exm_unlock_requests/{id}`). */
export type UnlockRequest = {
  id: string; staffId: string; teacherId?: string; cycleId: string; paperId: string; classId: string;
  /** shown in the inbox: "10-A", the paper's subject and the exam's title */
  classLabel?: string; subject?: string; examTitle?: string;
  reason: string; status: "Pending" | "Approved" | "Rejected"; at: string;
  decidedBy?: string; decidedAt?: string; decisionNote?: string; unlockUntil?: string;
};
export const unlockRequestId = (paperId: string, classId: string, staffId: string) => `ul_${paperId}_${classId}_${staffId}`.slice(0, 120);
/** What a teacher writes to ask for an unlock. One request per paper, class and teacher: asking again replaces a decided one. */
export function unlockRequestDoc(input: { staffId: string; cycleId: string; paperId: string; classId: string; classLabel: string; subject: string; examTitle: string; reason: string }, at = new Date().toISOString()): UnlockRequest {
  return { id: unlockRequestId(input.paperId, input.classId, input.staffId), staffId: input.staffId, teacherId: input.staffId, cycleId: input.cycleId, paperId: input.paperId, classId: input.classId,
    classLabel: input.classLabel, subject: input.subject, examTitle: input.examTitle, reason: input.reason.trim(), status: "Pending", at };
}
export const unlockReasonError = (reason: string) => (reason.trim().length < 5 ? "Say why you need the marks entry opened (at least 5 characters)." : reason.trim().length > 500 ? "Keep the reason under 500 characters." : "");
