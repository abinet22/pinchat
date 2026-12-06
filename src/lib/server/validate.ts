import { MAX_IMAGE_DATA_URL, MAX_MESSAGE_CHARS, PIN_ZONE_METERS } from "../constants";
import { distanceMeters, isValidCoord } from "../geo";
import { PERSONA_COLORS } from "../identity";
import type { Persona } from "../types";

export function bad(status: number, error: string) {
  return Response.json({ error }, { status });
}

export function parsePersona(v: unknown): Persona | null {
  if (!v || typeof v !== "object") return null;
  const { id, handle, color } = v as Record<string, unknown>;
  if (typeof id !== "string" || !/^s_[a-z0-9]{6,20}$/.test(id)) return null;
  if (typeof handle !== "string" || !/^[A-Za-z]{2,24}\d{1,2}$/.test(handle)) return null;
  if (typeof color !== "string" || !PERSONA_COLORS.includes(color)) return null;
  return { id, handle, color };
}

export function parseLocation(v: unknown): { lat: number; lng: number } | null {
  if (!v || typeof v !== "object") return null;
  const { lat, lng } = v as Record<string, unknown>;
  return isValidCoord(lat, lng) ? { lat, lng: lng as number } : null;
}

/** Location is used only for this check and is never stored or broadcast. */
export function withinZone(user: { lat: number; lng: number }, pin: { lat: number; lng: number }) {
  return distanceMeters(user, pin) <= PIN_ZONE_METERS;
}

export function cleanText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // Strip control characters except newlines, collapse excess blank lines.
  const t = v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return t.length <= MAX_MESSAGE_CHARS ? t : null;
}

/**
 * Accepts only client-compressed JPEG/WebP data URLs, and rejects any that still
 * carry an EXIF block (GPS, device info). The client re-encodes through a
 * canvas, which drops all metadata.
 */
export function checkImage(v: unknown): { ok: true; image?: string } | { ok: false; error: string } {
  if (v === undefined || v === null || v === "") return { ok: true };
  if (typeof v !== "string") return { ok: false, error: "Invalid photo." };
  if (v.length > MAX_IMAGE_DATA_URL) return { ok: false, error: "Photo is too large." };
  const m = /^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m) return { ok: false, error: "Photos must be JPEG or WebP." };
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.includes(Buffer.from("Exif\0\0", "binary"))) {
    return { ok: false, error: "Photo still contains EXIF metadata." };
  }
  return { ok: true, image: v };
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
