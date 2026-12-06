import { authenticate, authError } from "@/lib/server/auth";
import { postMessage } from "@/lib/server/service";
import { bad, checkImage, cleanText, parseLocation, readJson } from "@/lib/server/validate";

/** Post to a pin (needs proximity) or a private/group chat (needs accepted membership). */
export async function POST(req: Request, ctx: RouteContext<"/api/channels/[id]/messages">) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const { id } = await ctx.params;
  const body = await readJson(req);
  if (!body) return bad(400, "Invalid request.");

  const text = cleanText(body.text);
  if (text === null) return bad(400, "Messages are limited to 500 characters.");
  const img = checkImage(body.image);
  if (!img.ok) return bad(400, img.error);
  if (!text && !img.image) return bad(400, "Say something, or attach a photo.");

  const result = await postMessage(id, auth.persona, { text, image: img.image, location: parseLocation(body.location) });
  if (!result.ok) return bad(result.status, result.error);
  return Response.json({ message: result.value }, { status: 201 });
}
