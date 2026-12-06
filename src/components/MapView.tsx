"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { PinSummary } from "@/lib/types";
import type { MapViewProps as Props } from "./mapTypes";

const meIcon = L.divIcon({ className: "", html: '<div class="pc-me"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });

/** Pin size and pulse speed come from live participants and recent message velocity. */
function pinIcon(pin: PinSummary, selected: boolean) {
  const heat = pin.activeCount * 6 + pin.recentCount * 2;
  const size = Math.round(30 + Math.min(30, heat));
  const quiet = pin.activeCount === 0 && pin.recentCount === 0;
  const speed = pin.recentCount >= 5 || pin.activeCount >= 3 ? 1.1 : pin.recentCount >= 2 || pin.activeCount >= 1 ? 1.9 : 3.2;
  const label = pin.activeCount > 0 ? pin.activeCount : pin.messageCount > 99 ? "99+" : pin.messageCount;
  const color = quiet ? "#9aa3b2" : "#d7ff3c";
  return L.divIcon({
    className: "",
    html: `<div class="pc-pin${quiet ? " quiet" : ""}${selected ? " selected" : ""}" style="--size:${size}px;--c:${color};--speed:${speed}s"><span class="ring"></span><span class="core">${label}</span></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function FitRadius({ center, radius, recenterKey }: { center: Props["center"]; radius: number; recenterKey: Props["recenterKey"] }) {
  const map = useMap();
  // Refit only when the ring or recenter request changes, not on every GPS tick.
  useEffect(() => {
    map.flyToBounds(L.latLng(center.lat, center.lng).toBounds(radius * 2.3), { duration: 0.6, padding: [24, 24] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, radius, recenterKey]);
  return null;
}

function FocusPin({ focus }: { focus: Props["focus"] }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.panTo([focus.lat, focus.lng], { animate: true });
  }, [map, focus]);
  return null;
}

function PanWatcher({ onPan }: { onPan: Props["onPan"] }) {
  const map = useMapEvents({
    dragend: () => {
      const c = map.getCenter();
      onPan?.({ lat: c.lat, lng: c.lng });
    },
  });
  return null;
}

function PinMarker({ pin, selected, onSelect }: { pin: PinSummary; selected: boolean; onSelect: (id: string) => void }) {
  const icon = useMemo(
    () => pinIcon(pin, selected),
    // Rebuild the icon only when what it shows changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pin.activeCount, pin.recentCount, pin.messageCount, selected],
  );
  return (
    <Marker
      position={[pin.lat, pin.lng]}
      icon={icon}
      zIndexOffset={selected ? 1000 : pin.activeCount * 10 + pin.recentCount}
      eventHandlers={{ click: () => onSelect(pin.id) }}
      keyboard
      title={pin.title}
    >
      <Tooltip direction="top" offset={[0, -18]} className="pin-tip">
        {pin.title}
      </Tooltip>
    </Marker>
  );
}

export default function MapView({ center, me, radius, pins, selectedId, onSelect, recenterKey, focus, onPan }: Props) {
  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={15}
      zoomControl={false}
      className="h-full w-full"
      worldCopyJump
      attributionControl
    >
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        subdomains="abcd"
        maxZoom={20}
      />
      <Circle
        center={[center.lat, center.lng]}
        radius={radius}
        pathOptions={{ color: "#d7ff3c", weight: 1.5, opacity: 0.7, fillColor: "#d7ff3c", fillOpacity: 0.05, dashArray: "6 8" }}
        interactive={false}
      />
      <Marker position={[me.lat, me.lng]} icon={meIcon} interactive={false} zIndexOffset={-100} />
      {pins.map((pin) => (
        <PinMarker key={pin.id} pin={pin} selected={pin.id === selectedId} onSelect={onSelect} />
      ))}
      <FitRadius center={center} radius={radius} recenterKey={recenterKey} />
      <FocusPin focus={focus} />
      <PanWatcher onPan={onPan} />
    </MapContainer>
  );
}
