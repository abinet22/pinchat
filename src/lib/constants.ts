import type { RadiusOption } from "./types";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = DAY_MS;
export const PIN_TTL_MS = DAY_MS;
export const MESSAGE_TTL_MS = DAY_MS;

export const MAX_MESSAGE_CHARS = 500;
export const RATE_LIMIT_COUNT = 5;
export const RATE_LIMIT_WINDOW_MS = 10_000;

export const PIN_TITLE_MIN = 3;
export const PIN_TITLE_MAX = 60;
export const PIN_CREATE_LIMIT = 3;
export const PIN_CREATE_WINDOW_MS = 10 * 60 * 1000;

/** A user must be within this distance of a pin to post in it. */
export const PIN_ZONE_METERS = 2000;

/** Unique reports that auto-hide a message. */
export const REPORT_HIDE_THRESHOLD = 3;

/** Max size of a compressed photo (data URL length). */
export const MAX_IMAGE_DATA_URL = 600_000;

export const RADIUS_OPTIONS: { value: RadiusOption; label: string; hint: string }[] = [
  { value: 100, label: "100m", hint: "Hyper-local" },
  { value: 500, label: "500m", hint: "Neighborhood" },
  { value: 2000, label: "2km", hint: "District" },
];

/** Used when the browser can't or won't share a location. */
export const FALLBACK_LOCATION = { lat: 40.758, lng: -73.9855 };
