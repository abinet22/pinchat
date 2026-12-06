"use client";
import { loadSession } from "./identity";
import { telegramInitData } from "./telegram";
import type { Session } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Creates or confirms this persona on the server. Safe to call repeatedly. */
export async function registerSession(s: Session) {
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      persona: { id: s.id, handle: s.handle, color: s.color },
      secret: s.secret,
      expiresAt: s.expiresAt,
      telegramInitData: telegramInitData(),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Couldn't start your session.", res.status);
}

/** JSON request signed with the session secret. Re-registers once if the server doesn't know us. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const s = loadSession();
  if (!s) throw new ApiError("Your persona has expired. Reload for a new one.", 401);

  const send = () =>
    fetch(path, {
      method: init.method ?? "GET",
      cache: "no-store",
      headers: {
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        "x-pc-session": s.id,
        "x-pc-secret": s.secret,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  let res = await send();
  if (res.status === 401) {
    const peek = await res.clone().json().catch(() => ({}));
    if (peek.code === "unregistered") {
      await registerSession(s);
      res = await send();
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong.", res.status);
  return data as T;
}

export function streamUrl(channelId: string) {
  const s = loadSession();
  const q = new URLSearchParams({ session: s?.id ?? "", secret: s?.secret ?? "" });
  return `/api/channels/${channelId}/stream?${q}`;
}

export const errorText = (err: unknown, fallback = "Something went wrong.") => (err instanceof Error ? err.message : fallback);
