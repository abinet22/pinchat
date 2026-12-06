import { authenticate, authError } from "@/lib/server/auth";
import { createGroup, inbox, startDirect } from "@/lib/server/service";
import { bad, readJson } from "@/lib/server/validate";

/** Your chats and pending invites. */
export async function GET(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  return Response.json(await inbox(auth.persona), { headers: { "Cache-Control": "no-store" } });
}

/**
 * Start a chat. { kind: "direct", with: sessionId } invites one person;
 * { kind: "group", title, invite?: sessionId[] } creates a group. Invitees must accept.
 */
export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return authError(auth);
  const body = await readJson(req);
  if (!body) return bad(400, "Invalid request.");

  if (body.kind === "direct") {
    if (typeof body.with !== "string") return bad(400, "Who do you want to chat with?");
    const r = await startDirect(auth.persona, body.with);
    return r.ok ? Response.json({ conversation: r.value }, { status: 201 }) : bad(r.status, r.error);
  }
  if (body.kind === "group") {
    const invite = Array.isArray(body.invite) ? body.invite.filter((x): x is string => typeof x === "string") : [];
    const r = await createGroup(auth.persona, typeof body.title === "string" ? body.title : "", invite);
    return r.ok ? Response.json({ conversation: r.value }, { status: 201 }) : bad(r.status, r.error);
  }
  return bad(400, "kind must be 'direct' or 'group'.");
}
