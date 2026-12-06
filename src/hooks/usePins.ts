"use client";
import { useCallback, useEffect, useState } from "react";
import type { PinSummary, RadiusOption } from "@/lib/types";

/** Polls nearby pins. Coordinates are rounded so small GPS jitter doesn't refetch. */
export function usePins(coords: { lat: number; lng: number } | null, radius: RadiusOption) {
  const [pins, setPins] = useState<PinSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);

  const lat = coords ? Math.round(coords.lat * 1e4) / 1e4 : null;
  const lng = coords ? Math.round(coords.lng * 1e4) / 1e4 : null;

  useEffect(() => {
    if (lat === null || lng === null) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const load = async () => {
      try {
        const res = await fetch(`/api/pins?lat=${lat}&lng=${lng}&radius=${radius}`, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { pins: PinSummary[] };
        if (!cancelled) {
          setPins(data.pins);
          setLoaded(true);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    };
    load();
    const t = setInterval(load, 5_000);
    return () => {
      cancelled = true;
      ctrl.abort();
      clearInterval(t);
    };
  }, [lat, lng, radius, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const upsert = useCallback((pin: PinSummary) => setPins((list) => [pin, ...list.filter((p) => p.id !== pin.id)]), []);

  return { pins, loaded, error, refresh, upsert };
}
