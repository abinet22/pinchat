"use client";
import dynamic from "next/dynamic";
import type { MapViewProps } from "./mapTypes";

const Blank = () => <div className="h-full w-full bg-[#0d1014]" />;

// Load only the map engine in use.
const GoogleMapView = dynamic(() => import("./GoogleMapView"), { ssr: false, loading: Blank });
const LeafletMapView = dynamic(() => import("./MapView"), { ssr: false, loading: Blank });

/** Google Maps when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is set; otherwise the free OpenStreetMap fallback. */
export const MAP_ENGINE = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ? "google" : "leaflet";

export default function AppMap(props: MapViewProps) {
  return MAP_ENGINE === "google" ? <GoogleMapView {...props} /> : <LeafletMapView {...props} />;
}
