import type { PinSummary, RadiusOption } from "@/lib/types";

export type LatLng = { lat: number; lng: number };

export type MapViewProps = {
  /** Center of the search ring: the user's position, or an area they chose to explore. */
  center: LatLng;
  /** The user's own position (the "you are here" dot). */
  me: LatLng;
  radius: RadiusOption;
  pins: PinSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Changing this refits the map to the ring. */
  recenterKey: string | number;
  focus: LatLng | null;
  /** Called with the map center after the user drags the map. */
  onPan?: (center: LatLng) => void;
};
