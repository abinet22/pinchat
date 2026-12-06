import { authenticate, authError } from "@/lib/server/auth";
import { inviteToGroup } from "@/lib/server/service";
import { bad, readJson } from "@/lib/server/validate";

/** Invite someone to a group. They join only after accepting. */
export async function POST(req: Request, ctx: RouteContext<"/api/conversations/[id]/members">) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const { id } = await ctx.params;
  const body = await readJson(req);
  if (typeof body?.sessionId !== "string") return bad(400, "Who do you want to invite?");
  const r = await inviteToGroup(id, auth.persona, body.sessionId);
  if (!r.ok) return bad(r.status, r.error);
  return Response.json({ conversation: r.value }, { status: 201 });
}
