"use client";
// Client-only entry to the Leaflet map (Leaflet needs `window`), split into its own chunk.
import dynamic from "next/dynamic";
import type { LiveMapProps } from "./LiveMap";

export type { MapBus, LiveMapProps } from "./LiveMap";

export const LiveMap = dynamic<LiveMapProps>(() => import("./LiveMap"), {
  ssr: false,
  loading: () => <div role="status" className="grid h-full w-full place-items-center bg-surface-container text-sm text-on-surface-variant">Loading map…</div>,
});
