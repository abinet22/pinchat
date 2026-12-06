"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { RATE_LIMIT_COUNT, RATE_LIMIT_WINDOW_MS } from "@/lib/constants";

/**
 * Client-side sliding-window limiter: at most 5 sends per 10 seconds, enforced
 * before a request leaves the device. The server enforces the same limit.
 */
export function useRateLimit(count = RATE_LIMIT_COUNT, windowMs = RATE_LIMIT_WINDOW_MS) {
  const stamps = useRef<number[]>([]);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => {
      const now = Date.now();
      stamps.current = stamps.current.filter((s) => now - s < windowMs);
      const left = stamps.current.length >= count ? Math.ceil((stamps.current[0] + windowMs - now) / 1000) : 0;
      setCooldown(left);
    }, 250);
    return () => clearTimeout(t);
  }, [cooldown, count, windowMs]);

  /** Returns true if the action may proceed, and records it. */
  const take = useCallback(() => {
    const now = Date.now();
    stamps.current = stamps.current.filter((s) => now - s < windowMs);
    if (stamps.current.length >= count) {
      setCooldown(Math.ceil((stamps.current[0] + windowMs - now) / 1000));
      return false;
    }
    stamps.current.push(now);
    if (stamps.current.length >= count) {
      setCooldown(Math.ceil((stamps.current[0] + windowMs - now) / 1000));
    }
    return true;
  }, [count, windowMs]);

  return { take, cooldown };
}
