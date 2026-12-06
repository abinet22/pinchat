"use client";
import { useEffect, useState } from "react";
import { FALLBACK_LOCATION } from "@/lib/constants";
import { isValidCoord } from "@/lib/geo";
import { tg } from "@/lib/telegram";

/**
 * idle: not started. locating: waiting for the first fix. live: real GPS fix.
 * cached: last known position on this device (shown instantly while locating, or when GPS fails).
 * fallback: no position at all; a demo location.
 */
export type GeoStatus = "idle" | "locating" | "live" | "cached" | "fallback";
export type GeoState = {
  status: GeoStatus;
  coords: { lat: number; lng: number } | null;
  accuracy?: number;
  reason?: string;
};

// Kept only on this device so the map can open where the user was last, without waiting for GPS.
const LAST_KEY = "pinchat.lastLocation";

function loadLast(): { lat: number; lng: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null");
    return v && isValidCoord(v.lat, v.lng) ? { lat: v.lat, lng: v.lng } : null;
  } catch {
    return null;
  }
}

function saveLast(lat: number, lng: number) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ lat, lng }));
  } catch {
    /* storage full or blocked: not important */
  }
}

/**
 * Watches the device position while `active`. Inside Telegram it uses the Mini App
 * LocationManager; in a browser, navigator.geolocation. Starts from the last known
 * position, and falls back to a demo location only when there is none.
 */
export function useGeolocation(active: boolean, forceDemo: boolean): GeoState {
  const [state, setState] = useState<GeoState>(() => {
    const last = typeof window === "undefined" ? null : loadLast();
    return last ? { status: "cached", coords: last } : { status: "idle", coords: null };
  });

  useEffect(() => {
    if (!active || forceDemo) return;
    let gotFix = false;
    let stopped = false;
    const fallback = (reason: string) =>
      setState((s) => {
        if (s.status === "live") return s;
        const last = loadLast();
        return last ? { status: "cached", coords: last, reason } : { status: "fallback", coords: FALLBACK_LOCATION, reason };
      });
    const fix = (lat: number, lng: number, accuracy?: number) => {
      if (stopped) return;
      gotFix = true;
      saveLast(lat, lng);
      setState({ status: "live", coords: { lat, lng }, accuracy });
    };
    const slow = setTimeout(() => {
      if (!gotFix) fallback("Location is taking too long");
    }, 12_000);

    // Telegram Mini App (Bot API 8.0+).
    const app = tg();
    const lm = app?.isVersionAtLeast("8.0") ? app.LocationManager : undefined;
    if (lm) {
      let poll: ReturnType<typeof setInterval> | undefined;
      const read = () =>
        lm.getLocation((d) => {
          if (d) fix(d.latitude, d.longitude, d.horizontal_accuracy ?? undefined);
          else if (!gotFix) fallback("Location permission denied in Telegram");
        });
      lm.init(() => {
        if (stopped) return;
        if (!lm.isLocationAvailable) return fallback("Location isn't available in Telegram here");
        read();
        poll = setInterval(read, 20_000);
      });
      return () => {
        stopped = true;
        clearTimeout(slow);
        if (poll) clearInterval(poll);
      };
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      const t = setTimeout(() => fallback("This browser can't share location"), 0);
      return () => {
        clearTimeout(t);
        clearTimeout(slow);
      };
    }

    const onError = (err: GeolocationPositionError) => {
      if (!gotFix) fallback(err.code === err.PERMISSION_DENIED ? "Location permission denied" : "Location unavailable");
    };
    // A quick coarse fix (Wi-Fi / network) so the map centers on the user within a second or two;
    // the high-accuracy watch below refines it.
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!gotFix) fix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 10_000 },
    );
    const watchId = navigator.geolocation.watchPosition(
      (pos) => fix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
      onError,
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watchId);
      clearTimeout(slow);
    };
  }, [active, forceDemo]);

  if (!active) return { status: "idle", coords: null };
  if (forceDemo) return { status: "fallback", coords: FALLBACK_LOCATION, reason: "Demo location" };
  if (state.status === "idle") return { status: "locating", coords: null };
  return state;
}
