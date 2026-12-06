import { authenticate, authError } from "@/lib/server/auth";
import { getConversation, leaveConversation } from "@/lib/server/service";
import { bad } from "@/lib/server/validate";

export async function GET(req: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const { id } = await ctx.params;
  const r = await getConversation(id, auth.persona);
  if (!r.ok) return bad(r.status, r.error);
  return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
}

/** Leave the chat (a private chat ends for both people). */
export async function DELETE(req: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const { id } = await ctx.params;
  const r = await leaveConversation(id, auth.persona);
  if (!r.ok) return bad(r.status, r.error);
  return Response.json({ ok: true });
}
