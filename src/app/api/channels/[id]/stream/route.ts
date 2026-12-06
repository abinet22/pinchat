import { authenticateQuery, authError } from "@/lib/server/auth";
import { hub } from "@/lib/server/hub";
import { channelAccess } from "@/lib/server/service";
import { bad } from "@/lib/server/validate";
import type { StreamEvent } from "@/lib/types";

/**
 * Server-Sent Events stream for a pin or a private/group chat. Stands in for
 * the WebSocket channel; Supabase Realtime relays events between server instances.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/channels/[id]/stream">) {
  const { id } = await ctx.params;
  const auth = await authenticateQuery(new URL(req.url));
  if (!auth.ok) return authError(auth);
  const access = await channelAccess(id, auth.persona.id);
  if (!access.ok) return bad(access.status, access.error);

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: StreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        if (event.type === "expired") close();
      };
      const unsubscribe = hub().subscribe(id, auth.persona.id, send);
      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(`: ping\n\n`));
      }, 15_000);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      cleanup = close;
      req.signal.addEventListener("abort", close);

      controller.enqueue(encoder.encode(`retry: 3000\n\n`));
      send({ type: "hello", activeCount: hub().activeCount(id) });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
