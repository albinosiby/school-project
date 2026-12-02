// Live bus location (data contract 14.10): tr_live/{busId}, written by the driver app about every 12 s while a trip runs.
// Pure helpers shared by Transport > Live tracking and the bus details page; no React, no Firestore.
import type { Bus, Crew, Trip, TripKind, TripStatus } from "./types";

/** tr_live/{busId}. Optional numbers are omitted (never null) when the phone does not know them. */
export type LiveFix = {
  id: string; busId: string; bus?: string; tripId?: string; kind?: TripKind; active?: boolean;
  lat?: number; lng?: number; heading?: number; speed?: number; accuracy?: number;
  at?: string; atMs?: number; crewId?: string; by?: string;
};

/** A fix older than this is stale (contract 14.10: the app may have been killed without the final write). */
export const LIVE_STALE_MS = 2 * 60_000;
export const IST = "Asia/Kolkata";

export type LiveState = "live" | "stale" | "off";

/** Epoch ms of the fix: `atMs`, else the ISO `at`; null when neither is usable. */
export function fixTime(fix: Pick<LiveFix, "at" | "atMs"> | null | undefined): number | null {
  if (!fix) return null;
  if (typeof fix.atMs === "number" && Number.isFinite(fix.atMs)) return fix.atMs;
  const parsed = fix.at ? Date.parse(fix.at) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

/** True when the doc carries a usable WGS84 position. */
export const hasPosition = (fix: LiveFix | null | undefined): fix is LiveFix & { lat: number; lng: number } =>
  !!fix && typeof fix.lat === "number" && typeof fix.lng === "number" && Number.isFinite(fix.lat) && Number.isFinite(fix.lng)
  && Math.abs(fix.lat) <= 90 && Math.abs(fix.lng) <= 180;

/**
 * live: sharing, position younger than 2 min; stale: still marked active but no fix for 2 min or more;
 * off (not running): no doc, `active: false`, or no position.
 */
export function liveState(fix: LiveFix | null | undefined, now: number): LiveState {
  if (!fix || fix.active !== true || !hasPosition(fix)) return "off";
  const t = fixTime(fix);
  if (t === null) return "stale";
  return now - t >= LIVE_STALE_MS ? "stale" : "live";
}

/** "just now", "12 s ago", "3 min ago", "2 h 5 min ago", "3 days ago". A fix slightly in the future (clock skew) is "just now". */
export function agoText(at: number | null | undefined, now: number): string {
  if (at === null || at === undefined || !Number.isFinite(at)) return "unknown";
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min ago` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** "10:42 AM" in IST */
export const istTime = (ms: number) => !Number.isFinite(ms) ? "—" :
  new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: true }).format(ms).toUpperCase();
/** "2 Dec, 10:42 AM" in IST */
export const istDateTime = (ms: number) => !Number.isFinite(ms) ? "—" :
  `${new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short" }).format(ms)}, ${istTime(ms)}`;
/** "2026-12-02": the IST calendar day (trip ids use the school's day) */
export const istDate = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

/** "Live · updated 12 s ago" / "Stale · last seen 10:42 AM (5 min ago)" / "Not running" (with the last sighting when known). */
export function liveStatusText(fix: LiveFix | null | undefined, now: number): string {
  const state = liveState(fix, now);
  const t = fixTime(fix);
  if (state === "live") return `Live · updated ${agoText(t, now)}`;
  const seen = t === null ? "" : `${now - t < 86_400_000 && istDate(t) === istDate(now) ? istTime(t) : istDateTime(t)} (${agoText(t, now)})`;
  if (state === "stale") return seen ? `Stale · last seen ${seen}` : "Stale · last seen time unknown";
  return "Not running";
}

export const LIVE_LABEL: Record<LiveState, string> = { live: "Live", stale: "Stale", off: "Not running" };

/** m/s -> "32 km/h" */
export const speedText = (mps?: number) => (typeof mps === "number" && Number.isFinite(mps) && mps >= 0 ? `${Math.round(mps * 3.6)} km/h` : undefined);
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
/** degrees from north -> "NE (45°)" */
export function headingText(deg?: number) {
  if (typeof deg !== "number" || !Number.isFinite(deg) || deg < 0) return undefined;
  const d = ((Math.round(deg) % 360) + 360) % 360;
  return `${POINTS[Math.round(d / 45) % 8]} (${d}°)`;
}

export const TRIP_STATUS_LABEL: Record<TripStatus, string> = { scheduled: "Scheduled", active: "On the road", completed: "Completed" };
export const TRIP_KIND_LABEL: Record<TripKind, string> = { pickup: "Pickup", drop: "Drop" };

/** Today's trips of one bus, pickup before drop. */
export const busTripsOn = (trips: Trip[], busId: string, date: string) =>
  trips.filter((t) => t.busId === busId && t.date === date).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "pickup" ? -1 : 1));

/** The trip that best describes the bus right now: the active one, the one being shared, the next scheduled, else the last completed. */
export function currentTrip(trips: Trip[], busId: string, date: string, fix?: LiveFix | null): Trip | undefined {
  const today = busTripsOn(trips, busId, date);
  return today.find((t) => t.status === "active")
    ?? (fix?.active ? today.find((t) => t.id === fix.tripId) : undefined)
    ?? today.find((t) => t.status === "scheduled")
    ?? [...today].reverse().find((t) => t.status === "completed");
}

const ORDER: Record<LiveState, number> = { live: 0, stale: 1, off: 2 };
/** live first, then stale, then not running; by bus number within a group */
export function liveOrder(a: { state: LiveState; number?: string }, b: { state: LiveState; number?: string }) {
  const na = Number((a.number ?? "").replace(/\D/g, "")) || 0, nb = Number((b.number ?? "").replace(/\D/g, "")) || 0;
  return ORDER[a.state] - ORDER[b.state] || na - nb || (a.number ?? "").localeCompare(b.number ?? "");
}

export type CrewContact = { name: string; phone?: string };
export type LiveBusRow = {
  bus: Bus; fix?: LiveFix; state: LiveState; at: number | null; trip?: Trip;
  driver?: CrewContact; attendant?: CrewContact;
};

/** One row per bus (tr_buses) with its tr_live fix, today's trip and the assigned crew; live first. */
export function liveRows(buses: Bus[], live: LiveFix[], trips: Trip[], crew: Crew[], now: number): LiveBusRow[] {
  const date = istDate(now);
  const contact = (id?: string, name?: string): CrewContact | undefined => {
    const member = id ? crew.find((c) => c.id === id) : undefined;
    const label = member?.name || name;
    return label ? { name: label, phone: member?.phone || undefined } : undefined;
  };
  return buses.map((bus) => {
    const fix = live.find((f) => f.id === bus.id);
    return {
      bus, fix, state: liveState(fix, now), at: fixTime(fix), trip: currentTrip(trips, bus.id, date, fix),
      driver: contact(bus.driverId, bus.driver), attendant: contact(bus.attendantId, bus.attendant),
    };
  }).sort((a, b) => liveOrder({ state: a.state, number: a.bus.number }, { state: b.state, number: b.bus.number }));
}
