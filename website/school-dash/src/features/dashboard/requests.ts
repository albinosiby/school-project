// Requests the Approvals inbox reads straight from their own collections (DATA_CONTRACT section 20; no stored
// `approvals` row): a teacher's request to enter marks after the last date, and gate passes of parents and staff.
import type { UnlockRequest } from "@/features/exams/entryLock";
import type { Approval } from "./data";

export const UNLOCK_SOURCE = "exm_unlock_requests";
export const GATE_SOURCE = "gate_passes";
export const NOT_STORED = [UNLOCK_SOURCE, GATE_SOURCE];

/** `gate_passes/{id}`: a parent asks for a child, a staff member for themself. */
export type GatePass = {
  id: string; kind: "student" | "staff"; studentId?: string; classId?: string; classLabel?: string; parentUid?: string; staffId?: string;
  name: string; date: string; time: string; returnTime?: string; reason: string; pickup?: string; pickupPhone?: string;
  status: "Pending" | "Approved" | "Rejected"; at: string; decidedBy?: string; decidedAt?: string; decisionNote?: string;
};
type StaffLite = { id: string; name?: string; department?: string };

const STATUS = { Pending: "pending", Approved: "approved", Rejected: "rejected" } as const;
const ref = (prefix: string, id: string) => `${prefix}-${id.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase()}`;
export const unlockRowId = (id: string) => `ulr_${id}`;
export const gateRowId = (id: string) => `gpr_${id}`;
/** "14:30" as "2:30 PM" */
export const clock12 = (hhmm: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? ""); if (!m) return hhmm ?? ""; const h = Number(m[1]); return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };

/** The inbox row of an unlock request. */
export function unlockApprovalRow(r: UnlockRequest, staff: StaffLite[]): Approval {
  const s = staff.find((x) => x.id === r.staffId);
  return {
    id: unlockRowId(r.id), requester: s?.name || r.staffId, ref: ref("MU", r.id), kind: "marks", dept: s?.department || "Examinations",
    title: `Marks entry unlock · ${r.subject || "Paper"}`,
    detail: [r.examTitle, r.classLabel && `Class ${r.classLabel}`, r.status === "Approved" && r.unlockUntil ? `open until ${new Date(r.unlockUntil).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "after the last date for marks entry"].filter(Boolean).join(" · "),
    remark: r.reason || "—", submitted: r.at ?? "", urgency: "After last date", tone: "warning", status: STATUS[r.status] ?? "pending",
    reason: r.decisionNote ?? "", decidedAt: r.decidedAt ?? "", source: UNLOCK_SOURCE, sourceId: r.id,
  };
}

/** The inbox row of a gate pass. A pass for today is urgent: the person is waiting to leave. */
export function gateApprovalRow(p: GatePass, staff: StaffLite[], today: string): Approval {
  const s = p.kind === "staff" ? staff.find((x) => x.id === p.staffId) : undefined;
  const soon = p.date === today;
  return {
    id: gateRowId(p.id), requester: p.name || s?.name || "—", ref: ref("GP", p.id), kind: "pass",
    dept: p.kind === "staff" ? s?.department || "Staff" : p.classLabel ? `Class ${p.classLabel}` : "Student",
    title: `Gate pass · ${p.kind === "staff" ? "Staff" : "Student"}`,
    detail: [p.date, `leaving ${clock12(p.time)}`, p.returnTime ? `back ${clock12(p.returnTime)}` : "not returning", p.kind === "student" && p.pickup ? `collected by ${p.pickup}${p.pickupPhone ? ` (${p.pickupPhone})` : ""}` : ""].filter(Boolean).join(" · "),
    remark: p.reason || "—", submitted: p.at ?? "", urgency: soon ? "Leaving today" : "Standard", tone: soon ? "danger" : "neutral", status: STATUS[p.status] ?? "pending",
    reason: p.decisionNote ?? "", decidedAt: p.decidedAt ?? "", source: GATE_SOURCE, sourceId: p.id,
  };
}

/** The decision written on a gate pass or on a rejected / reopened unlock request. */
export function requestDecisionPatch(status: Approval["status"], uid: string, note = "", at = new Date().toISOString()) {
  return status === "pending" ? { status: "Pending" as const, decidedBy: "", decidedAt: "", decisionNote: "" }
    : { status: status === "approved" ? "Approved" as const : "Rejected" as const, decidedBy: uid, decidedAt: at, decisionNote: note };
}
