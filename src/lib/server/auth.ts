import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SESSION_TTL_MS } from "../constants";
import type { Persona } from "../types";
import { repo } from "./repo";
import { parsePersona } from "./validate";

export const MAX_PERSONAS_PER_TELEGRAM_DAY = 5;

export type AuthResult = { ok: true; persona: Persona } | { ok: false; status: number; error: string; code?: "unregistered" };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const SECRET_RE = /^[a-f0-9]{64}$/;

/**
 * Verifies Telegram Mini App initData (HMAC-SHA256 with the bot token).
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyTelegramInitData(initData: string, botToken: string, maxAgeSec = 24 * 3600): { userId: number } | null {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheck).digest("hex");
  if (!safeEqual(expected, hash)) return null;

  const authDate = Number(params.get("auth_date"));
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "null") as { id?: number } | null;
    return typeof user?.id === "number" ? { userId: user.id } : null;
  } catch {
    return null;
  }
}

/**
 * Creates (or confirms) a server-side session for a client-generated persona.
 * Only a hash of the secret is stored. A Telegram user is stored only as a keyed
 * hash, which caps how many personas one account can spin up without revealing who it is.
 */
export async function registerSession(input: {
  persona: unknown;
  secret: unknown;
  expiresAt: unknown;
  telegramInitData: unknown;
}): Promise<AuthResult & { expiresAt?: number }> {
  const persona = parsePersona(input.persona);
  if (!persona) return { ok: false, status: 400, error: "Invalid persona." };
  if (typeof input.secret !== "string" || !SECRET_RE.test(input.secret)) return { ok: false, status: 400, error: "Invalid session secret." };
  const secretHash = sha256(input.secret);
  const now = Date.now();

  const existing = await repo().getSession(persona.id);
  if (existing) {
    if (!safeEqual(existing.secretHash, secretHash)) return { ok: false, status: 409, error: "That persona belongs to someone else." };
    if (existing.expiresAt <= now) return { ok: false, status: 401, error: "Your persona has expired." };
    return { ok: true, persona: { id: existing.id, handle: existing.handle, color: existing.color }, expiresAt: existing.expiresAt };
  }

  let tgHash: string | null = null;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (botToken && typeof input.telegramInitData === "string" && input.telegramInitData) {
    const tg = verifyTelegramInitData(input.telegramInitData, botToken);
    if (!tg) return { ok: false, status: 401, error: "Telegram sign-in couldn't be verified. Reopen the app from Telegram." };
    tgHash = createHmac("sha256", botToken).update(`tg:${tg.userId}`).digest("hex");
    const recent = await repo().countSessionsByTg(tgHash, now - SESSION_TTL_MS);
    if (recent >= MAX_PERSONAS_PER_TELEGRAM_DAY) {
      return { ok: false, status: 429, error: "You've used too many personas today. Try again tomorrow." };
    }
  } else if (process.env.TELEGRAM_REQUIRED === "1") {
    return { ok: false, status: 403, error: "PinChat is only available inside Telegram." };
  }

  // A client re-registering after a server restart keeps its original expiry, capped at 24h.
  const requested = typeof input.expiresAt === "number" ? input.expiresAt : now + SESSION_TTL_MS;
  const expiresAt = Math.min(Math.max(requested, now + 60_000), now + SESSION_TTL_MS);
  await repo().insertSession({ ...persona, secretHash, tgHash, createdAt: now, expiresAt });
  return { ok: true, persona, expiresAt };
}

async function check(id: string | null, secret: string | null): Promise<AuthResult> {
  if (!id || !secret || !/^s_[a-z0-9]{6,20}$/.test(id) || !SECRET_RE.test(secret)) {
    return { ok: false, status: 401, error: "Missing session.", code: "unregistered" };
  }
  const s = await repo().getSession(id);
  if (!s) return { ok: false, status: 401, error: "Session not found.", code: "unregistered" };
  if (!safeEqual(s.secretHash, sha256(secret))) return { ok: false, status: 401, error: "Invalid session." };
  if (s.expiresAt <= Date.now()) return { ok: false, status: 401, error: "Your 24-hour persona has expired. Reload for a new one." };
  return { ok: true, persona: { id: s.id, handle: s.handle, color: s.color } };
}

/** Authenticates a request by its x-pc-session / x-pc-secret headers. */
export function authenticate(req: Request) {
  return check(req.headers.get("x-pc-session"), req.headers.get("x-pc-secret"));
}

/** EventSource can't send headers, so streams pass credentials in the query string. */
export function authenticateQuery(url: URL) {
  return check(url.searchParams.get("session"), url.searchParams.get("secret"));
}

export function authError(a: Extract<AuthResult, { ok: false }>) {
  return Response.json({ error: a.error, code: a.code }, { status: a.status });
}
