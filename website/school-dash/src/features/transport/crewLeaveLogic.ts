// Crew leave (tr_crew_leaves, contract 14.5) wherever the office decides leave (Transport > Leaves, Staff & HR > Leave
// requests, the Approvals inbox) and the replacement crew for the bus (tr_covers, 14.12). Pure: no Firebase; the writes
// are in crewLeaves.ts. Unit tested in crewLeaveLogic.test.ts.
import type { Approval } from "@/features/dashboard/data";
import type { Bus, Crew, CrewCover, CrewLeave, CrewRole } from "./types";
import { busLabel, leaveDays } from "./logic";

/** How the leave lists name the crew roles (the Edvio Staff app calls the attendant a bus helper). */
export const CREW_ROLE_NAME: Record<CrewRole, string> = { driver: "Driver", attendant: "Bus helper" };
export const coverId = (leaveId: string) => `cov_${leaveId}`;
/** id of the Approvals inbox row read from a crew leave (no approvals mirror is stored, contract 14.12) */
export const crewApprovalId = (leaveId: string) => `crl_${leaveId}`;
export const CREW_SOURCE = "tr_crew_leaves";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-05" -> "5 Dec" */
export const dayLabel = (iso?: string) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso ?? ""); return m ? `${Number(m[2])} ${MON[Number(m[1]) - 1]}` : ""; };

type Span = { from?: string; to?: string };
const end = (s: Span) => s.to || s.from || "";
export const overlaps = (a: Span, b: Span) => !!a.from && !!b.from && a.from <= end(b) && end(a) >= b.from;
export const isLiveCover = (c: Pick<CrewCover, "status"> | undefined | null) => c?.status === "scheduled" || c?.status === "active";
/** the replacement of a leave, while it stands (scheduled or active) */
export const coverOf = (covers: CrewCover[], leaveId: string) => covers.find((c) => c.id === coverId(leaveId) && isLiveCover(c));

/** the bus a leave takes its crew member off: the leave's busId, else the crew member's */
export const leaveBusId = (l: Pick<CrewLeave, "busId" | "crewId">, crew: Pick<Crew, "id" | "busId">[]) => l.busId || crew.find((c) => c.id === l.crewId)?.busId || "";
export function leaveBusLabel(l: Pick<CrewLeave, "busId" | "crewId">, crew: Pick<Crew, "id" | "busId" | "bus">[], buses: Pick<Bus, "id" | "number">[]) {
  const id = leaveBusId(l, crew);
  return busLabel(buses.find((b) => b.id === id)) || crew.find((c) => c.id === l.crewId)?.bus || "";
}
/** "Driver · BUS-10" */
export const crewLeaveSubtitle = (l: CrewLeave, crew: Crew[], buses: Bus[]) => [CREW_ROLE_NAME[l.role] ?? l.role, leaveBusLabel(l, crew, buses)].filter(Boolean).join(" · ");

/** A crew member's own bus: while covering, the bus they left for the cover (coverPrevBusId), else tr_crew.busId. */
export function homeBusId(c: Pick<Crew, "id" | "busId" | "coverFor">, covers: CrewCover[]) {
  if (!c.coverFor) return c.busId ?? "";
  const cov = covers.find((x) => x.status === "active" && x.coverCrewId === c.id);
  return cov ? cov.coverPrevBusId ?? "" : c.busId ?? "";
}

export type CoverCandidate = { crew: Crew; current: string; warning: string };
/**
 * Who can cover `leave`: Active crew of the same role, not the absent person, not on approved leave overlapping the dates,
 * not already covering overlapping dates (this leave's own cover excepted). `current` = their own bus or "Spare"; `warning`
 * when taking them leaves that bus without its driver / helper.
 */
export function coverCandidates(leave: CrewLeave, crew: Crew[], leaves: CrewLeave[], covers: CrewCover[], buses: Bus[]): CoverCandidate[] {
  const busId = leaveBusId(leave, crew);
  return crew
    .filter((c) => c.role === leave.role && (c.status ?? "Active") === "Active" && c.id !== leave.crewId)
    .filter((c) => !leaves.some((x) => x.crewId === c.id && x.status === "Approved" && overlaps(x, leave)))
    .filter((c) => !covers.some((v) => isLiveCover(v) && v.coverCrewId === c.id && v.leaveId !== leave.id && overlaps(v, leave)))
    .map((c) => {
      const own = homeBusId(c, covers), bus = own ? buses.find((b) => b.id === own) : undefined;
      const current = own ? busLabel(bus) || c.bus || own : "Spare";
      const warning = own && own !== busId ? `${current} will have no ${leave.role === "attendant" ? "helper" : "driver"} on these days.` : "";
      return { crew: c, current, warning };
    })
    .sort((a, b) => Number(!!a.warning) - Number(!!b.warning) || a.crew.name.localeCompare(b.crew.name));
}

/** tr_covers/cov_{leaveId} for `cover` replacing the leave's crew member (contract 14.12); the functions set it active. */
export function coverBody(leave: CrewLeave, cover: Crew, ctx: { crew: Crew[]; buses: Bus[]; covers: CrewCover[] }, uid: string, at = new Date().toISOString()): Omit<CrewCover, "id"> {
  const prev = ctx.covers.find((c) => c.id === coverId(leave.id));
  const absent = ctx.crew.find((c) => c.id === leave.crewId);
  return {
    leaveId: leave.id, busId: leaveBusId(leave, ctx.crew), bus: leaveBusLabel(leave, ctx.crew, ctx.buses), role: leave.role,
    absentCrewId: leave.crewId, absentName: leave.name || absent?.name || "", coverCrewId: cover.id, coverName: cover.name,
    coverPrevBusId: homeBusId(cover, ctx.covers), from: leave.from, to: leave.to || leave.from, status: "scheduled",
    createdAt: prev?.createdAt ?? at, createdBy: prev?.createdBy ?? uid, updatedAt: at, updatedBy: uid,
  };
}

/** "Ravi, covering for Test Driver until 5 Dec" for a bus seat with an active cover, else "" */
export function busCoverText(busId: string, role: CrewRole, covers: CrewCover[]) {
  const c = covers.find((x) => x.status === "active" && x.busId === busId && x.role === role);
  return c ? `${c.coverName}, covering for ${c.absentName || "the regular crew"} until ${dayLabel(c.to)}` : "";
}

const APPROVAL_STATUS = { Pending: "pending", Approved: "approved", Rejected: "rejected" } as const;
/** The Approvals inbox row of a crew leave: read from tr_crew_leaves, never stored (id crl_{leaveId}, source tr_crew_leaves). */
export function crewApprovalRow(l: CrewLeave, crew: Crew[], buses: Bus[]): Approval {
  const days = Number(l.days) || leaveDays(l.from, l.to);
  const c = crew.find((x) => x.id === l.crewId);
  return {
    id: crewApprovalId(l.id), requester: l.name || c?.name || l.crewId, ref: `TR-${l.id.slice(-6).toUpperCase()}`, kind: "leave", dept: "Transport",
    title: `Transport leave · ${l.type || "Leave"}`,
    detail: [crewLeaveSubtitle(l, crew, buses), `${days} day${days === 1 ? "" : "s"}`, `${l.from}${l.to && l.to !== l.from ? ` to ${l.to}` : ""}`].join(" · "),
    remark: l.reason || "—", submitted: l.appliedAt ?? "", urgency: "Standard", tone: "neutral", status: APPROVAL_STATUS[l.status] ?? "pending",
    reason: l.decisionNote ?? "", decidedAt: l.decidedAt ?? "", source: CREW_SOURCE, sourceId: l.id,
  };
}
