import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveMapProps } from "./LiveMap";
import { LiveTrackingPanel } from "./LiveTrackingPanel";
import { BusLiveLocation, NOT_SHARING } from "./BusLiveLocation";
import { BusDetailsView } from "./BusDetailsView";
import { TransportView } from "./TransportView";
import type { Bus } from "./types";
import { renderUI, screen, seed, setUrl, within, writes } from "@/test/render";

// Leaflet needs a real browser: the map is replaced by a list of its markers and props.
const mapProps: LiveMapProps[] = [];
vi.mock("./LiveMapLoader", () => ({
  LiveMap: (props: LiveMapProps) => {
    mapProps.push(props);
    return <div role="region" aria-label={props.label} data-focus={props.focusId ?? ""}>
      {props.buses.map((b) => <button key={b.id} type="button" data-state={b.state} onClick={() => props.onSelect?.(b.id)}>marker {b.label}</button>)}
    </div>;
  },
}));

const NOW = Date.parse("2026-12-02T04:30:00Z"); // 10:00 AM IST
beforeEach(() => { mapProps.length = 0; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

const bus = (id: string, number: string, extra: Partial<Bus> = {}) => ({ id, number, regNo: `KL-07-${number}`, capacity: 20, routeName: `Route ${number}`,
  stops: [], pickupStart: "", dropStart: "", status: "Active", studentCount: 0, ...extra });
const fix = (busId: string, extra: Record<string, unknown> = {}) => ({ id: busId, busId, bus: "Bus", tripId: `2026-12-02_${busId}_pickup`, kind: "pickup",
  active: true, lat: 9.98, lng: 76.28, at: new Date(NOW - 12_000).toISOString(), atMs: NOW - 12_000, crewId: "crw_1", ...extra });
const trip = (busId: string, kind: "pickup" | "drop", status: string, extra: Record<string, unknown> = {}) => ({ id: `2026-12-02_${busId}_${kind}`, busId, bus: "Bus", routeName: "R",
  date: "2026-12-02", kind, status, total: 5, boarded: 0, dropped: 0, absent: 0, ...extra });

function seedFleet() {
  seed({
    tr_buses: [bus("bus_01", "14", { driverId: "crw_1", attendantId: "crw_2" }), bus("bus_02", "9"), bus("bus_03", "3", { driver: "Legacy Driver" })],
    tr_crew: [{ id: "crw_1", name: "Ravi Kumar", role: "driver", phone: "9000000014" }, { id: "crw_2", name: "Sita Kumar", role: "attendant", phone: "9000000015" }],
    tr_live: [fix("bus_01", { speed: 10, heading: 90 }), fix("bus_02", { atMs: NOW - 5 * 60_000, at: new Date(NOW - 5 * 60_000).toISOString() })],
    tr_trips: [trip("bus_01", "pickup", "active"), trip("bus_03", "pickup", "completed"), trip("bus_03", "drop", "scheduled")],
  });
}
const item = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) }).closest("li")!;

describe("Transport > Live tracking", () => {
  it("lists every bus with live / stale / not running status, today's trip and crew contacts", () => {
    seedFleet();
    renderUI(<LiveTrackingPanel />);
    const list = screen.getByRole("list", { name: "Buses" });
    expect(within(list).getAllByRole("listitem").map((li) => within(li).getAllByText(/^Bus \d+$/)[0].textContent)).toEqual(["Bus 14", "Bus 9", "Bus 3"]);

    const live = item("Bus 14");
    expect(within(live).getByText("Live · updated 12 s ago")).toBeInTheDocument();
    expect(within(live).getByText("Pickup")).toBeInTheDocument();
    expect(within(live).getByText("On the road")).toBeInTheDocument();
    expect(within(live).getByText("Ravi Kumar")).toBeInTheDocument();
    expect(within(live).getByRole("link", { name: "Call Ravi Kumar (9000000014)" })).toHaveAttribute("href", "tel:9000000014");
    expect(within(live).getByText("Sita Kumar")).toBeInTheDocument();
    expect(within(live).getByRole("link", { name: "Bus details" })).toHaveAttribute("href", "/transport/buses/bus_01");

    expect(within(item("Bus 9")).getByText("Stale · last seen 09:55 AM (5 min ago)")).toBeInTheDocument();
    expect(within(item("Bus 9")).getByText("No trip today")).toBeInTheDocument();
    expect(within(item("Bus 9")).getAllByText("Not assigned")).toHaveLength(2);

    const off = item("Bus 3");
    expect(within(off).getByText("Not running", { selector: "p" })).toBeInTheDocument();
    expect(within(off).getByText("Drop")).toBeInTheDocument(); // next scheduled trip after the completed pickup
    expect(within(off).getByText("Legacy Driver")).toBeInTheDocument();

    expect(screen.getByText("1 live")).toBeInTheDocument();
    // markers only for buses with a position, styled by state
    expect(screen.getByRole("button", { name: "marker Bus 14" })).toHaveAttribute("data-state", "live");
    expect(screen.getByRole("button", { name: "marker Bus 9" })).toHaveAttribute("data-state", "stale");
    expect(screen.queryByRole("button", { name: "marker Bus 3" })).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it("focuses a bus on the map from the list and from its marker", async () => {
    seedFleet();
    const { user } = renderUI(<LiveTrackingPanel />);
    const map = screen.getByRole("region", { name: "Live bus map" });
    expect(map).toHaveAttribute("data-focus", "");
    await user.click(screen.getByRole("button", { name: /^Bus 9/ }));
    expect(map).toHaveAttribute("data-focus", "bus_02");
    expect(screen.getByRole("button", { name: /^Bus 9/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "marker Bus 14" }));
    expect(map).toHaveAttribute("data-focus", "bus_01");
    // a bus without a position explains why nothing is shown
    await user.click(screen.getByRole("button", { name: /^Bus 3/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Bus 3 has no location to show");
    await user.click(screen.getByRole("button", { name: "Show all buses" }));
    expect(map).toHaveAttribute("data-focus", "");
  });

  it("shows empty states with no buses and with no bus sharing", () => {
    renderUI(<LiveTrackingPanel />);
    expect(screen.getByText("No buses yet")).toBeInTheDocument();
    expect(screen.getByText(/No bus is sharing its location/)).toBeInTheDocument();
  });

  it("is a Transport tab, deep-linkable to a bus", () => {
    seedFleet();
    setUrl("/transport?tab=live&bus=bus_02");
    renderUI(<TransportView />);
    expect(screen.getByRole("tab", { name: /Live tracking/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Live bus map" })).toHaveAttribute("data-focus", "bus_02");
  });
});

describe("Bus details > Live location", () => {
  const b = bus("bus_01", "14") as Bus;
  it("shows the bus on a following map with update time, speed, heading and today's trips", () => {
    seed({ tr_live: [fix("bus_01", { speed: 10, heading: 90, accuracy: 8.4, by: "Ravi" })],
      tr_trips: [trip("bus_01", "pickup", "active", { startedAt: "2026-12-02T01:30:00Z" }), trip("bus_01", "drop", "scheduled")] });
    renderUI(<BusLiveLocation bus={b} />);
    const region = screen.getByRole("region", { name: "Live location" });
    expect(within(region).getByRole("button", { name: "marker Bus 14" })).toHaveAttribute("data-state", "live");
    expect(mapProps.at(-1)).toMatchObject({ focusId: "bus_01", follow: true });
    expect(within(region).getByText("09:59 AM IST (12 s ago)")).toBeInTheDocument();
    expect(within(region).getByText("36 km/h")).toBeInTheDocument();
    expect(within(region).getByText("E (90°)")).toBeInTheDocument();
    expect(within(region).getByText("± 8 m")).toBeInTheDocument();
    expect(within(region).getByText("On the road")).toBeInTheDocument();
    expect(within(region).getByText("07:00 AM")).toBeInTheDocument();
    expect(within(region).getByText("Scheduled")).toBeInTheDocument();
  });

  it("warns when the fix is stale but keeps the last position", () => {
    seed({ tr_live: [fix("bus_01", { atMs: NOW - 4 * 60_000 })] });
    renderUI(<BusLiveLocation bus={b} />);
    expect(screen.getByRole("status")).toHaveTextContent("No update for 4 min");
    expect(screen.getByRole("button", { name: "marker Bus 14" })).toHaveAttribute("data-state", "stale");
  });

  it("shows the not-sharing empty state when no doc exists or the trip ended", () => {
    const { unmount } = renderUI(<BusLiveLocation bus={b} />);
    expect(screen.getByText(NOT_SHARING)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /location map/ })).toBeNull();
    expect(screen.getByText(/No trip today yet/)).toBeInTheDocument();
    unmount();
    seed({ tr_live: [fix("bus_01", { active: false, atMs: NOW - 20 * 60_000 })] });
    renderUI(<BusLiveLocation bus={b} />);
    expect(screen.getByText(NOT_SHARING)).toBeInTheDocument();
    expect(screen.getByText("Last shared 2 Dec, 09:40 AM IST (20 min ago).")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /marker/ })).toBeNull();
  });

  it("appears on the bus details page", () => {
    seed({ tr_buses: [b], tr_live: [fix("bus_01")] });
    renderUI(<BusDetailsView busId="bus_01" />);
    expect(screen.getByRole("region", { name: "Live location" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All buses map" })).toHaveAttribute("href", "/transport?tab=live&bus=bus_01");
  });
});
