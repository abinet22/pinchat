import { authenticate, authError } from "@/lib/server/auth";
import { reportMessage } from "@/lib/server/service";
import { bad } from "@/lib/server/validate";

export async function POST(req: Request, ctx: RouteContext<"/api/messages/[id]/report">) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const { id } = await ctx.params;
  const result = await reportMessage(id, auth.persona);
  if (!result.ok) return bad(result.status, result.error);
  return Response.json(result.value);
}
