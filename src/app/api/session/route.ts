import { authenticate, authError, registerSession } from "@/lib/server/auth";
import { deleteIdentity } from "@/lib/server/service";
import { bad, readJson } from "@/lib/server/validate";

/** Register a client-generated persona (idempotent). Called on entry and after any server restart. */
export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return bad(400, "Invalid request.");
  const result = await registerSession({
    persona: body.persona,
    secret: body.secret,
    expiresAt: body.expiresAt,
    telegramInitData: body.telegramInitData,
  });
  if (!result.ok) return authError(result);
  return Response.json({ persona: result.persona, expiresAt: result.expiresAt });
}

/** Drop this identity: delete every message it posted, leave all chats, end the session. */
export async function DELETE(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  return Response.json(await deleteIdentity(auth.persona));
}
