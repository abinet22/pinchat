import { PIN_TITLE_MAX, PIN_TITLE_MIN } from "@/lib/constants";
import { isValidCoord } from "@/lib/geo";
import { authenticate, authError } from "@/lib/server/auth";
import { createPin, listPinsNear } from "@/lib/server/service";
import { bad, parseLocation, readJson } from "@/lib/server/validate";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const radius = Math.min(2000, Math.max(50, Number(url.searchParams.get("radius")) || 500));
  if (!isValidCoord(lat, lng)) return bad(400, "lat and lng are required.");
  return Response.json({ pins: await listPinsNear(lat, lng, radius) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const body = await readJson(req);
  if (!body) return bad(400, "Invalid request.");
  const loc = parseLocation(body.location);
  if (!loc) return bad(400, "We need your location to drop a pin.");

  const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  if (title.length < PIN_TITLE_MIN || title.length > PIN_TITLE_MAX) {
    return bad(400, `Titles are ${PIN_TITLE_MIN}–${PIN_TITLE_MAX} characters.`);
  }
  const result = await createPin(auth.persona, title, loc);
  if (!result.ok) return bad(result.status, result.error);
  return Response.json({ pin: result.value }, { status: 201 });
}
