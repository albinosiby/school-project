"use client";
// OpenStreetMap (Leaflet) map of bus positions for Transport > Live tracking and the bus details page.
// Browser only: load it through LiveMapLoader (next/dynamic, ssr: false); Leaflet touches `window` on import.
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import L from "leaflet";
import type { LiveState } from "./liveLocation";

export type MapBus = { id: string; label: string; lat: number; lng: number; state: LiveState; heading?: number };
export type LiveMapProps = {
  buses: MapBus[];
  /** bus to centre on (list click / single-bus page) */
  focusId?: string | null;
  /** keep the focused bus centred as it moves */
  follow?: boolean;
  onSelect?: (id: string) => void;
  /** change it to fit the view to the buses again ("Show all buses") */
  fitSignal?: number;
  /** accessible name of the map region */
  label?: string;
  className?: string;
};

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const INDIA: L.LatLngTuple = [22.5, 79];
const FOCUS_ZOOM = 16;
const PIN: Record<LiveState, string> = {
  live: "bg-success text-white ring-success/30",
  stale: "bg-warning text-white ring-warning/30",
  off: "bg-outline text-white ring-outline/30 opacity-75",
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function icon(bus: MapBus, focused: boolean) {
  const arrow = bus.state === "live" && typeof bus.heading === "number"
    ? `<span aria-hidden="true" style="display:inline-block;transform:rotate(${Math.round(bus.heading)}deg)">&#9650;</span>` : "";
  return L.divIcon({
    className: "", iconSize: [0, 0], iconAnchor: [0, 0],
    html: `<div class="inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold shadow-md ring-4 ${PIN[bus.state]}${focused ? " scale-110 outline-2 outline-white" : ""}">`
      + `${arrow}<span>${esc(bus.label)}</span></div>`,
  });
}

export default function LiveMap({ buses, focusId, follow, onSelect, fitSignal = 0, label = "Bus map", className }: LiveMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const looks = useRef(new Map<string, string>());
  const fitted = useRef(false);
  const focused = useRef<string | null | undefined>(undefined);
  const lastFit = useRef(fitSignal);
  const followed = useRef("");
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { center: INDIA, zoom: 5, zoomControl: true, attributionControl: true });
    L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    mapRef.current = map;
    const current = markers.current, currentLooks = looks.current;
    return () => { map.remove(); mapRef.current = null; current.clear(); currentLooks.clear(); fitted.current = false; focused.current = undefined; };
  }, []);

  // markers follow the snapshot: add new buses, move and restyle existing ones, drop buses that went away
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lastFit.current !== fitSignal) { lastFit.current = fitSignal; fitted.current = false; }
    const seen = new Set<string>();
    for (const bus of buses) {
      seen.add(bus.id);
      const existing = markers.current.get(bus.id);
      const look = JSON.stringify([bus.label, bus.state, bus.heading, bus.id === focusId]);
      if (existing) {
        const at = existing.getLatLng();
        if (at.lat !== bus.lat || at.lng !== bus.lng) existing.setLatLng([bus.lat, bus.lng]);
        if (looks.current.get(bus.id) !== look) {
          existing.setIcon(icon(bus, bus.id === focusId));
          existing.setZIndexOffset(bus.state === "live" ? 1000 : 0);
        }
      } else {
        const marker = L.marker([bus.lat, bus.lng], { icon: icon(bus, bus.id === focusId), title: bus.label, keyboard: true, zIndexOffset: bus.state === "live" ? 1000 : 0 })
          .on("click", () => select.current?.(bus.id)).addTo(map);
        markers.current.set(bus.id, marker);
      }
      looks.current.set(bus.id, look);
    }
    for (const [id, marker] of markers.current) if (!seen.has(id)) { marker.remove(); markers.current.delete(id); looks.current.delete(id); }

    const target = focusId ? buses.find((b) => b.id === focusId) : undefined;
    if (target) {
      // a new focus jumps to the bus; while following, pan along as it moves
      if (focused.current !== focusId) map.setView([target.lat, target.lng], Math.max(map.getZoom(), FOCUS_ZOOM));
      else if (follow && followed.current !== `${target.lat},${target.lng}`) map.panTo([target.lat, target.lng]);
      followed.current = `${target.lat},${target.lng}`;
      focused.current = focusId;
      fitted.current = true;
      return;
    }
    focused.current = focusId;
    if (fitted.current) return;
    // first view: fit the live buses (else the stale ones, else every known position)
    const pick = (s: LiveState[]) => buses.filter((b) => s.includes(b.state));
    const group = [pick(["live"]), pick(["stale"]), buses].find((g) => g.length) ?? [];
    if (!group.length) return;
    if (group.length === 1) map.setView([group[0].lat, group[0].lng], FOCUS_ZOOM);
    else map.fitBounds(L.latLngBounds(group.map((b) => [b.lat, b.lng] as L.LatLngTuple)), { padding: [48, 48], maxZoom: FOCUS_ZOOM });
    fitted.current = true;
  }, [buses, focusId, follow, fitSignal]);

  return <div ref={el} role="region" aria-label={label} className={className ?? "isolate h-full w-full"} style={{ zIndex: 0 }} />;
}
