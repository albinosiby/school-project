import { describe, expect, it } from "vitest";
import {
  LIVE_STALE_MS, agoText, currentTrip, fixTime, hasPosition, headingText, istDate, istTime, liveRows, liveState, liveStatusText, speedText,
  type LiveFix,
} from "./liveLocation";
import type { Bus, Crew, Trip } from "./types";

// 2026-12-02 10:00:00 IST
const NOW = Date.parse("2026-12-02T04:30:00Z");
const fix = (extra: Partial<LiveFix> = {}): LiveFix => ({
  id: "bus_01", busId: "bus_01", bus: "Bus 14", tripId: "2026-12-02_bus_01_pickup", kind: "pickup", active: true,
  lat: 9.98, lng: 76.28, at: new Date(NOW - 12_000).toISOString(), atMs: NOW - 12_000, crewId: "crw_001", by: "Ravi", ...extra,
});
const trip = (kind: "pickup" | "drop", status: Trip["status"], extra: Partial<Trip> = {}): Trip => ({
  id: `2026-12-02_bus_01_${kind}`, busId: "bus_01", bus: "Bus 14", routeName: "North", date: "2026-12-02", kind, status,
  total: 5, boarded: 0, dropped: 0, absent: 0, ...extra,
});

describe("liveState", () => {
  it("is live for an active fix younger than 2 minutes", () => {
    expect(liveState(fix(), NOW)).toBe("live");
    expect(liveState(fix({ atMs: NOW - LIVE_STALE_MS + 1 }), NOW)).toBe("live");
  });
  it("is stale from 2 minutes without a fix while still marked active", () => {
    expect(liveState(fix({ atMs: NOW - LIVE_STALE_MS }), NOW)).toBe("stale");
    expect(liveState(fix({ atMs: NOW - 30 * 60_000 }), NOW)).toBe("stale");
  });
  it("is not running with no doc, active false or no position", () => {
    expect(liveState(undefined, NOW)).toBe("off");
    expect(liveState(null, NOW)).toBe("off");
    expect(liveState(fix({ active: false }), NOW)).toBe("off");
    expect(liveState(fix({ lat: undefined, lng: undefined }), NOW)).toBe("off");
    expect(liveState(fix({ lat: 200 }), NOW)).toBe("off");
  });
  it("treats a fix slightly in the future (clock skew) as live", () => {
    expect(liveState(fix({ atMs: NOW + 30_000 }), NOW)).toBe("live");
  });
  it("falls back to the ISO `at` when atMs is missing, and is stale when neither is usable", () => {
    expect(fixTime(fix({ atMs: undefined, at: new Date(NOW - 5_000).toISOString() }))).toBe(NOW - 5_000);
    expect(liveState(fix({ atMs: undefined, at: new Date(NOW - 5 * 60_000).toISOString() }), NOW)).toBe("stale");
    expect(liveState(fix({ atMs: undefined, at: "garbage" }), NOW)).toBe("stale");
    expect(hasPosition(fix())).toBe(true);
  });
});

describe("agoText", () => {
  it("reads naturally at each scale", () => {
    expect(agoText(NOW, NOW)).toBe("just now");
    expect(agoText(NOW + 10_000, NOW)).toBe("just now");
    expect(agoText(NOW - 12_000, NOW)).toBe("12 s ago");
    expect(agoText(NOW - 59_999, NOW)).toBe("59 s ago");
    expect(agoText(NOW - 60_000, NOW)).toBe("1 min ago");
    expect(agoText(NOW - 47 * 60_000, NOW)).toBe("47 min ago");
    expect(agoText(NOW - 2 * 3_600_000, NOW)).toBe("2 h ago");
    expect(agoText(NOW - 125 * 60_000, NOW)).toBe("2 h 5 min ago");
    expect(agoText(NOW - 86_400_000, NOW)).toBe("1 day ago");
    expect(agoText(NOW - 3 * 86_400_000, NOW)).toBe("3 days ago");
    expect(agoText(null, NOW)).toBe("unknown");
  });
});

describe("status text and formatting (IST)", () => {
  it("labels live, stale and not running", () => {
    expect(liveStatusText(fix(), NOW)).toBe("Live · updated 12 s ago");
    expect(liveStatusText(fix({ atMs: NOW - 5 * 60_000 }), NOW)).toBe("Stale · last seen 09:55 AM (5 min ago)");
    expect(liveStatusText(fix({ atMs: NOW - 2 * 86_400_000 }), NOW)).toBe("Stale · last seen 30 Nov, 10:00 AM (2 days ago)");
    expect(liveStatusText(fix({ active: false }), NOW)).toBe("Not running");
    expect(liveStatusText(undefined, NOW)).toBe("Not running");
  });
  it("formats IST time and day regardless of the machine's zone", () => {
    expect(istTime(Date.parse("2026-12-02T09:15:00Z"))).toBe("02:45 PM");
    expect(istDate(Date.parse("2026-12-01T19:00:00Z"))).toBe("2026-12-02");
    expect(istTime(NaN)).toBe("—");
  });
  it("converts speed to km/h and heading to a compass point", () => {
    expect(speedText(10)).toBe("36 km/h");
    expect(speedText(0)).toBe("0 km/h");
    expect(speedText(undefined)).toBeUndefined();
    expect(headingText(0)).toBe("N (0°)");
    expect(headingText(44.6)).toBe("NE (45°)");
    expect(headingText(359)).toBe("N (359°)");
    expect(headingText(200)).toBe("S (200°)");
    expect(headingText(undefined)).toBeUndefined();
  });
});

describe("currentTrip", () => {
  it("prefers the active trip, then the next scheduled, then the last completed; ignores other days and buses", () => {
    const other = { ...trip("pickup", "active"), id: "x", busId: "bus_02" };
    const yesterday = { ...trip("drop", "active"), id: "y", date: "2026-12-01" };
    expect(currentTrip([trip("pickup", "completed"), trip("drop", "active"), other, yesterday], "bus_01", "2026-12-02")?.kind).toBe("drop");
    expect(currentTrip([trip("pickup", "completed"), trip("drop", "scheduled")], "bus_01", "2026-12-02")?.kind).toBe("drop");
    expect(currentTrip([trip("drop", "scheduled"), trip("pickup", "scheduled")], "bus_01", "2026-12-02")?.kind).toBe("pickup");
    expect(currentTrip([trip("pickup", "completed"), trip("drop", "completed")], "bus_01", "2026-12-02")?.kind).toBe("drop");
    expect(currentTrip([other, yesterday], "bus_01", "2026-12-02")).toBeUndefined();
  });
});

describe("liveRows", () => {
  const bus = (id: string, number: string, extra: Partial<Bus> = {}) => ({ id, number, regNo: "", capacity: 5, routeName: "R", stops: [], pickupStart: "", dropStart: "", status: "Active", studentCount: 0, ...extra }) as Bus;
  it("orders live, stale, not running and resolves crew phones from tr_crew", () => {
    const crew = [{ id: "crw_1", name: "Ravi", phone: "90000 00001" }] as Crew[];
    const rows = liveRows(
      [bus("bus_03", "3"), bus("bus_02", "12", { driverId: "crw_1", driver: "Old name", attendant: "Sita" }), bus("bus_01", "14"), bus("bus_04", "2")],
      [fix({ id: "bus_01" }), fix({ id: "bus_03", atMs: NOW - 10 * 60_000 }), fix({ id: "bus_04", active: false })],
      [trip("pickup", "active")], crew, NOW);
    expect(rows.map((r) => [r.bus.id, r.state])).toEqual([["bus_01", "live"], ["bus_03", "stale"], ["bus_04", "off"], ["bus_02", "off"]]);
    expect(rows[0].trip?.kind).toBe("pickup");
    expect(rows[3].driver).toEqual({ name: "Ravi", phone: "90000 00001" });
    expect(rows[3].attendant).toEqual({ name: "Sita", phone: undefined });
    expect(rows[2].driver).toBeUndefined();
  });
});
