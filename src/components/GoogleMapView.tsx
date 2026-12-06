"use client";
import { AdvancedMarker, AdvancedMarkerAnchorPoint, APIProvider, Circle, ColorScheme, Map, useMap } from "@vis.gl/react-google-maps";
import { useEffect, type CSSProperties } from "react";
import type { PinSummary } from "@/lib/types";
import type { MapViewProps } from "./mapTypes";

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
// Advanced markers and the dark color scheme need a Map ID. DEMO_MAP_ID works for development;
// create your own in Google Cloud (Map Management) for production.
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";

const ACCENT = "#d7ff3c";

function boundsAround(c: { lat: number; lng: number }, meters: number): google.maps.LatLngBoundsLiteral {
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.max(0.01, Math.cos((c.lat * Math.PI) / 180)));
  return { north: c.lat + dLat, south: c.lat - dLat, east: c.lng + dLng, west: c.lng - dLng };
}

function FitRadius({ center, radius, recenterKey }: Pick<MapViewProps, "center" | "radius" | "recenterKey">) {
  const map = useMap();
  // Refit only when the ring or a recenter request changes, not on every GPS tick.
  useEffect(() => {
    map?.fitBounds(boundsAround(center, radius * 1.15), 24);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, radius, recenterKey]);
  return null;
}

function FocusPin({ focus }: Pick<MapViewProps, "focus">) {
  const map = useMap();
  useEffect(() => {
    if (map && focus) map.panTo(focus);
  }, [map, focus]);
  return null;
}

/** Same look as the Leaflet pins: size and pulse speed come from activity. */
function PinGlyph({ pin, selected }: { pin: PinSummary; selected: boolean }) {
  const heat = pin.activeCount * 6 + pin.recentCount * 2;
  const size = Math.round(30 + Math.min(30, heat));
  const quiet = pin.activeCount === 0 && pin.recentCount === 0;
  const speed = pin.recentCount >= 5 || pin.activeCount >= 3 ? 1.1 : pin.recentCount >= 2 || pin.activeCount >= 1 ? 1.9 : 3.2;
  const label = pin.activeCount > 0 ? pin.activeCount : pin.messageCount > 99 ? "99+" : pin.messageCount;
  const style = { "--size": `${size}px`, "--c": quiet ? "#9aa3b2" : ACCENT, "--speed": `${speed}s` } as CSSProperties;
  return (
    <div className={`pc-pin${quiet ? " quiet" : ""}${selected ? " selected" : ""}`} style={style}>
      <span className="ring" />
      <span className="core">{label}</span>
    </div>
  );
}

export default function GoogleMapView({ center, me, radius, pins, selectedId, onSelect, recenterKey, focus, onPan }: MapViewProps) {
  return (
    <APIProvider apiKey={API_KEY}>
      <Map
        mapId={MAP_ID}
        colorScheme={ColorScheme.DARK}
        defaultCenter={center}
        defaultZoom={15}
        gestureHandling="greedy"
        disableDefaultUI
        clickableIcons={false}
        className="h-full w-full"
        onDragend={(e) => {
          const c = e.map.getCenter();
          if (c) onPan?.({ lat: c.lat(), lng: c.lng() });
        }}
      >
        <Circle
          center={center}
          radius={radius}
          strokeColor={ACCENT}
          strokeOpacity={0.7}
          strokeWeight={1.5}
          fillColor={ACCENT}
          fillOpacity={0.05}
          clickable={false}
        />
        <AdvancedMarker position={me} anchorPoint={AdvancedMarkerAnchorPoint.CENTER} zIndex={1} clickable={false}>
          <div className="pc-me" />
        </AdvancedMarker>
        {pins.map((pin) => {
          const selected = pin.id === selectedId;
          return (
            <AdvancedMarker
              key={pin.id}
              position={{ lat: pin.lat, lng: pin.lng }}
              anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
              zIndex={selected ? 1000 : 10 + pin.activeCount * 10 + pin.recentCount}
              title={pin.title}
              onClick={() => onSelect(pin.id)}
            >
              <PinGlyph pin={pin} selected={selected} />
            </AdvancedMarker>
          );
        })}
        <FitRadius center={center} radius={radius} recenterKey={recenterKey} />
        <FocusPin focus={focus} />
      </Map>
    </APIProvider>
  );
}
