"use client";
// Transport > Live tracking: every bus on an OpenStreetMap map from tr_live (contract 14.10, realtime) beside a list of
// all buses with their sharing status, today's trip and crew. Read only.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import { Badge, Button, Card, EmptyState, LoadingSkeleton, type Tone } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/cn";
import { LiveMap, type MapBus } from "./LiveMapLoader";
import { busDetailsHref } from "./busRecords";
import { busLabel } from "./shared";
import { LIVE_LABEL, TRIP_KIND_LABEL, TRIP_STATUS_LABEL, hasPosition, liveRows, liveStatusText, type CrewContact, type LiveBusRow, type LiveFix, type LiveState } from "./liveLocation";
import type { Bus, Crew, Trip, TripStatus } from "./types";

export const LIVE_TONE: Record<LiveState, Tone> = { live: "success", stale: "warning", off: "neutral" };
export const TRIP_TONE: Record<TripStatus, Tone> = { scheduled: "neutral", active: "info", completed: "success" };

export function TripSummary({ trip }: { trip?: Trip }) {
  if (!trip) return <span className="text-outline">No trip today</span>;
  return <span className="inline-flex flex-wrap items-center gap-1.5">
    <span>{TRIP_KIND_LABEL[trip.kind] ?? trip.kind}</span>
    <Badge tone={TRIP_TONE[trip.status] ?? "neutral"}>{TRIP_STATUS_LABEL[trip.status] ?? trip.status}</Badge>
  </span>;
}

export function CrewLine({ role, person }: { role: string; person?: CrewContact }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
    <span className="text-outline">{role}:</span>
    {person ? <>
      <span className="font-medium">{person.name}</span>
      {person.phone && <a href={`tel:${person.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1 text-secondary hover:underline"
        aria-label={`Call ${person.name} (${person.phone})`}><Phone size={12} aria-hidden="true" />{person.phone}</a>}
    </> : <span className="text-outline">Not assigned</span>}
  </div>;
}

/** Map markers: every bus with a known position (live, stale, or the last sighting of a bus that is not running). */
export const mapBuses = (rows: LiveBusRow[]): MapBus[] => rows.flatMap(({ bus, fix, state }) => hasPosition(fix)
  ? [{ id: bus.id, label: busLabel(bus) || bus.id, lat: fix.lat, lng: fix.lng, state, heading: fix.heading }] : []);

export function LiveTrackingPanel({ initialBusId }: { initialBusId?: string }) {
  const buses = useCollection<Bus>("tr_buses");
  const live = useCollection<LiveFix>("tr_live");
  const trips = useCollection<Trip>("tr_trips");
  const crew = useCollection<Crew>("tr_crew");
  const now = useNow(5_000);
  const [focusId, setFocusId] = useState<string | null>(initialBusId ?? null);
  const [fitSignal, setFitSignal] = useState(0);
  const rows = useMemo(() => liveRows(buses.rows, live.rows, trips.rows, crew.rows, now), [buses.rows, live.rows, trips.rows, crew.rows, now]);
  // markers only change with the snapshot or a state flip, not on every clock tick
  const markerKey = JSON.stringify(mapBuses(rows));
  const markers = useMemo(() => JSON.parse(markerKey) as MapBus[], [markerKey]);
  const counts = { live: 0, stale: 0, off: 0 } as Record<LiveState, number>;
  rows.forEach((r) => { counts[r.state]++; });
  const focused = rows.find((r) => r.bus.id === focusId);

  if (!buses.ready || !live.ready) return <Card className="p-5"><LoadingSkeleton variant="table" label="Loading live tracking…" /></Card>;

  return <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
    <Card className="relative min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/50 px-5 py-3">
        <p className="text-sm text-on-surface-variant" aria-live="polite">
          <span className="font-semibold text-success">{counts.live} live</span> · {counts.stale} stale · {counts.off} not running
        </p>
        <Button size="sm" variant="ghost" onClick={() => { setFocusId(null); setFitSignal((n) => n + 1); }}>Show all buses</Button>
      </div>
      <div className="h-[60vh] min-h-[420px]">
        <LiveMap buses={markers} focusId={focusId} follow fitSignal={fitSignal} onSelect={setFocusId} label="Live bus map" />
      </div>
      {focused && !hasPosition(focused.fix) && <p role="status" className="border-t border-outline-variant/50 px-5 py-3 text-sm text-on-surface-variant">
        {busLabel(focused.bus)} has no location to show. It appears when the driver starts a trip in the driver app.
      </p>}
      {!markers.length && <p className="border-t border-outline-variant/50 px-5 py-3 text-sm text-on-surface-variant">
        No bus is sharing its location. A bus appears on the map when its driver starts a trip in the driver app.
      </p>}
    </Card>

    <Card className="min-w-0 overflow-hidden">
      <div className="border-b border-outline-variant/50 px-5 py-3">
        <h2 className="font-semibold">Buses</h2>
        <p className="t-caption text-outline">Locations update about every 12 seconds while a trip runs. Times in IST.</p>
      </div>
      {!rows.length ? <EmptyState title="No buses yet" hint="Add buses under Transport > Buses." /> :
        <ul aria-label="Buses" className="max-h-[calc(60vh+52px)] min-h-[420px] divide-y divide-outline-variant/50 overflow-y-auto">
          {rows.map((row) => {
            const selected = row.bus.id === focusId;
            return <li key={row.bus.id} className={cn("px-5 py-3", selected && "bg-primary-container/40")}>
              <button type="button" aria-pressed={selected} onClick={() => setFocusId(row.bus.id)}
                className="flex w-full min-w-0 items-start justify-between gap-3 text-left">
                <span className="min-w-0">
                  <span className="block font-semibold">{busLabel(row.bus) || row.bus.id}</span>
                  <span className="block truncate t-caption text-outline">{[row.bus.regNo, row.bus.routeName].filter(Boolean).join(" · ")}</span>
                </span>
                <Badge tone={LIVE_TONE[row.state]}>{LIVE_LABEL[row.state]}</Badge>
              </button>
              <p className={cn("mt-1 text-sm", row.state === "live" ? "text-success" : row.state === "stale" ? "text-warning" : "text-on-surface-variant")}>
                {liveStatusText(row.fix, now)}
              </p>
              <div className="mt-2 grid gap-1">
                <div className="flex flex-wrap items-center gap-x-2 text-sm"><span className="text-outline">Today:</span><TripSummary trip={row.trip} /></div>
                <CrewLine role="Driver" person={row.driver} />
                <CrewLine role="Attendant" person={row.attendant} />
              </div>
              <Link href={busDetailsHref(row.bus.id)} className="mt-2 inline-block text-xs font-semibold text-secondary hover:underline">Bus details</Link>
            </li>;
          })}
        </ul>}
    </Card>
  </div>;
}
