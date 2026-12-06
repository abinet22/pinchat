import { isValidCoord } from "@/lib/geo";
import { repo } from "@/lib/server/repo";
import { getPinSummary } from "@/lib/server/service";
import { bad } from "@/lib/server/validate";

export async function GET(req: Request, ctx: RouteContext<"/api/pins/[id]">) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const pin = await getPinSummary(id, isValidCoord(lat, lng) ? { lat, lng } : undefined);
  if (!pin) return bad(404, "This pin has expired or never existed.");
  const messages = await repo().listMessages(id, Date.now());
  return Response.json({ pin, messages }, { headers: { "Cache-Control": "no-store" } });
}
