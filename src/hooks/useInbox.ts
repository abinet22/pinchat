"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Inbox } from "@/lib/types";

const EMPTY: Inbox = { conversations: [], invites: [] };

/** Polls your chats and invites so new invites show up as a badge. */
export function useInbox(active: boolean) {
  const [inbox, setInbox] = useState<Inbox>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const load = async () => {
      try {
        const data = await api<Inbox>("/api/conversations");
        if (!cancelled) {
          setInbox(data);
          setLoaded(true);
        }
      } catch {
        /* keep the last good inbox */
      }
    };
    load();
    const t = setInterval(load, 5_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [active, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { inbox: active ? inbox : EMPTY, loaded, refresh };
}
