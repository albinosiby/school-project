import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import LiveMap from "./LiveMap";

// Real Leaflet in jsdom (no tiles load): markers, labels, attribution and marker clicks.
describe("LiveMap (Leaflet)", () => {
  it("renders OSM tiles with attribution and one labelled marker per bus, restyled and removed with the data", () => {
    const onSelect = vi.fn();
    const buses = [
      { id: "bus_01", label: "Bus 14", lat: 9.98, lng: 76.28, state: "live" as const, heading: 90 },
      { id: "bus_02", label: "Bus <9>", lat: 9.99, lng: 76.3, state: "stale" as const },
    ];
    const { container, rerender } = render(<div style={{ width: 600, height: 400 }}><LiveMap buses={buses} onSelect={onSelect} label="Live bus map" /></div>);
    expect(container.querySelector(".leaflet-control-attribution")?.textContent).toContain("OpenStreetMap contributors");
    const tile = container.querySelector(".leaflet-tile-pane");
    expect(tile).not.toBeNull();
    const pins = () => [...container.querySelectorAll(".leaflet-marker-icon")];
    expect(pins().map((p) => p.textContent?.replace("▲", ""))).toEqual(["Bus 14", "Bus <9>"]);
    expect(pins()[0].innerHTML).toContain("bg-success");
    expect(pins()[1].innerHTML).toContain("bg-warning");
    expect(pins()[1].innerHTML).not.toContain("<9>"); // label is escaped
    pins()[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith("bus_02");

    rerender(<div style={{ width: 600, height: 400 }}><LiveMap buses={[{ ...buses[0], state: "off" }]} onSelect={onSelect} label="Live bus map" /></div>);
    expect(pins()).toHaveLength(1);
    expect(pins()[0].innerHTML).toContain("bg-outline");
  });
});
