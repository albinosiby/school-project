"use client";
// Bus details > Live location: this bus's tr_live fix (contract 14.10) on an OpenStreetMap map that follows it, with
// the last update, speed / heading and today's trips. Read only.
import Link from "next/link";
import { Badge, Card, EmptyState, LoadingSkeleton } from "@/components/ui";
import { useCollection } from "@/lib/useCollection";
import { useNow } from "@/lib/useNow";
import { LiveMap, type MapBus } from "./LiveMapLoader";
import { LIVE_TONE, TRIP_TONE } from "./LiveTrackingPanel";
import { busLabel } from "./shared";
import {
  LIVE_LABEL, TRIP_KIND_LABEL, TRIP_STATUS_LABEL, agoText, busTripsOn, fixTime, hasPosition, headingText, istDate, istDateTime,
  istTime, liveState, liveStatusText, speedText, type LiveFix,
} from "./liveLocation";
import type { Bus, Trip } from "./types";

export const NOT_SHARING = "The bus is not sharing its location. It appears when the driver starts a trip in the driver app.";

export function BusLiveLocation({ bus }: { bus: Bus }) {
  const live = useCollection<LiveFix>("tr_live");
  const trips = useCollection<Trip>("tr_trips");
  const now = useNow(5_000);
  const fix = live.rows.find((row) => row.id === bus.id);
  const state = liveState(fix, now);
  const at = fixTime(fix);
  const today = busTripsOn(trips.rows, bus.id, istDate(now));
  const label = busLabel(bus) || bus.id;
  const shown = hasPosition(fix) && state !== "off";
  const lat = shown ? fix.lat : null, lng = shown ? fix.lng : null, heading = shown ? fix.heading : undefined;
  const busId = bus.id;
  // rebuilt each clock tick; LiveMap only touches a marker when its position or look changes
  const markers: MapBus[] = lat === null || lng === null ? [] : [{ id: busId, label, lat, lng, heading, state }];

  const facts: [string, string | undefined][] = state === "off" ? [] : [
    ["Last updated", at === null ? undefined : `${istDate(at) === istDate(now) ? istTime(at) : istDateTime(at)} IST (${agoText(at, now)})`],
    ["Speed", speedText(fix?.speed)], ["Heading", headingText(fix?.heading)],
    ["Accuracy", typeof fix?.accuracy === "number" ? `± ${Math.round(fix.accuracy)} m` : undefined],
    ["Shared by", fix?.by], ["Trip", fix?.kind ? TRIP_KIND_LABEL[fix.kind] : undefined],
  ];

  return <Card role="region" aria-label="Live location" className="mb-5 min-w-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/50 p-5">
      <div>
        <h2 className="text-lg font-semibold">Live location</h2>
        <p className="mt-1 text-sm text-on-surface-variant">{live.ready ? liveStatusText(fix, now) : "Loading…"}</p>
      </div>
      <div className="flex items-center gap-3">
        <Badge tone={LIVE_TONE[state]}>{LIVE_LABEL[state]}</Badge>
        <Link href={`/transport?tab=live&bus=${encodeURIComponent(bus.id)}`} className="text-sm font-semibold text-secondary hover:underline">All buses map</Link>
      </div>
    </div>
    {!live.ready ? <LoadingSkeleton variant="details" label="Loading live location…" className="p-5" /> :
      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_320px]">
        {state === "off" ? <div className="border-outline-variant/50 lg:border-r">
          <EmptyState title="Not sharing location" hint={NOT_SHARING} />
          {at !== null && <p className="px-5 pb-5 text-center text-sm text-outline">Last shared {istDateTime(at)} IST ({agoText(at, now)}).</p>}
        </div> : <div className="min-w-0 border-outline-variant/50 lg:border-r">
          {state === "stale" && <p role="status" className="bg-warning-container px-5 py-2 text-sm text-warning">
            No update for {agoText(at, now).replace(" ago", "")}. The driver app may be closed or offline; the map shows the last known position.
          </p>}
          <div className="h-80 sm:h-96"><LiveMap buses={markers} focusId={bus.id} follow label={`${label} location map`} /></div>
        </div>}
        <div className="grid content-start gap-4 p-5">
          {facts.some(([, value]) => value) && <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            {facts.filter(([, value]) => value).map(([name, value]) => <div key={name} className="contents">
              <dt className="text-outline">{name}</dt><dd className="break-words">{value}</dd>
            </div>)}
          </dl>}
          <div>
            <h3 className="t-label-caps mb-2 text-on-surface-variant">Today&apos;s trips</h3>
            {!today.length ? <p className="text-sm text-outline">No trip today yet. The driver app creates the day&apos;s trips when the crew opens it.</p> :
              <ul className="grid gap-2 text-sm">
                {today.map((trip) => <li key={trip.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{TRIP_KIND_LABEL[trip.kind] ?? trip.kind}</span>
                  <span className="flex items-center gap-2">
                    {trip.startedAt && <span className="t-caption text-outline">{istTime(Date.parse(trip.startedAt))}{trip.endedAt ? ` – ${istTime(Date.parse(trip.endedAt))}` : ""}</span>}
                    <Badge tone={TRIP_TONE[trip.status] ?? "neutral"}>{TRIP_STATUS_LABEL[trip.status] ?? trip.status}</Badge>
                  </span>
                </li>)}
              </ul>}
          </div>
        </div>
      </div>}
  </Card>;
}
