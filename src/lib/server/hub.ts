import type { RealtimeChannel } from "@supabase/supabase-js";
import { randomId } from "../identity";
import type { StreamEvent } from "../types";
import { repo } from "./repo";
import { SupabaseRepo } from "./repo/supabase";

type Listener = (event: StreamEvent) => void;

/** What crosses between server instances. Messages travel by id (photos are too big to broadcast). */
type Wire = { origin: string; channelId: string; event: StreamEvent | { type: "message-ref"; messageId: string } };

/**
 * Real-time fan-out to open SSE streams on this server, plus presence.
 * With Supabase configured, every event is also relayed over a Supabase
 * Realtime broadcast channel so streams on other server instances get it too.
 */
class Hub {
  private listeners = new Map<string, Set<Listener>>();
  /** channelId → sessionId → open connection count (this instance only). */
  private presence = new Map<string, Map<string, number>>();
  private readonly origin = randomId("i_");
  private bridge: RealtimeChannel | null = null;

  constructor() {
    const r = repo();
    if (r instanceof SupabaseRepo) {
      this.bridge = r.db.channel("pinchat-events", { config: { broadcast: { self: false } } });
      this.bridge
        .on("broadcast", { event: "e" }, ({ payload }) => {
          void this.receive(payload as Wire);
        })
        .subscribe();
    }
  }

  private async receive(w: Wire) {
    if (w.origin === this.origin || !this.listeners.has(w.channelId)) return;
    if (w.event.type === "message-ref") {
      const message = await repo().getMessage(w.event.messageId);
      if (message) this.emitLocal(w.channelId, { type: "message", message });
      return;
    }
    this.emitLocal(w.channelId, w.event);
  }

  private emitLocal(channelId: string, event: StreamEvent) {
    for (const fn of this.listeners.get(channelId) ?? []) {
      try {
        fn(event);
      } catch {
        /* a dead stream is cleaned up by its own abort handler */
      }
    }
  }

  publish(channelId: string, event: StreamEvent) {
    this.emitLocal(channelId, event);
    if (this.bridge) {
      const wire: Wire = {
        origin: this.origin,
        channelId,
        event: event.type === "message" ? { type: "message-ref", messageId: event.message.id } : event,
      };
      void this.bridge.send({ type: "broadcast", event: "e", payload: wire });
    }
  }

  subscribe(channelId: string, sessionId: string, fn: Listener) {
    const people = this.presence.get(channelId) ?? new Map<string, number>();
    const before = people.size;
    people.set(sessionId, (people.get(sessionId) ?? 0) + 1);
    this.presence.set(channelId, people);
    // Tell everyone already here; the newcomer gets the count in its "hello".
    if (people.size !== before) this.publish(channelId, { type: "presence", activeCount: people.size });

    const set = this.listeners.get(channelId) ?? new Set<Listener>();
    set.add(fn);
    this.listeners.set(channelId, set);

    return () => {
      set.delete(fn);
      if (!set.size) this.listeners.delete(channelId);
      const n = (people.get(sessionId) ?? 1) - 1;
      if (n <= 0) people.delete(sessionId);
      else people.set(sessionId, n);
      if (!people.size) this.presence.delete(channelId);
      if (n <= 0) this.publish(channelId, { type: "presence", activeCount: people.size });
    };
  }

  activeCount(channelId: string) {
    return this.presence.get(channelId)?.size ?? 0;
  }

  watchedChannels() {
    return [...this.listeners.keys()];
  }
}

const g = globalThis as unknown as { __pinchatHub?: Hub };
export function hub(): Hub {
  return (g.__pinchatHub ??= new Hub());
}
