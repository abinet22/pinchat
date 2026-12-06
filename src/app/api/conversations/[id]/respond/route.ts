import { authenticate, authError } from "@/lib/server/auth";
import { respondToInvite } from "@/lib/server/service";
import { bad, readJson } from "@/lib/server/validate";

/** Accept or decline an invite: { accept: boolean }. */
export async function POST(req: Request, ctx: RouteContext<"/api/conversations/[id]/respond">) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const { id } = await ctx.params;
  const body = await readJson(req);
  if (typeof body?.accept !== "boolean") return bad(400, "accept must be true or false.");
  const r = await respondToInvite(id, auth.persona, body.accept);
  if (!r.ok) return bad(r.status, r.error);
  return Response.json({ conversation: r.value });
}
