import {
  MESSAGE_TTL_MS,
  PIN_CREATE_LIMIT,
  PIN_CREATE_WINDOW_MS,
  PIN_TTL_MS,
  RATE_LIMIT_COUNT,
  RATE_LIMIT_WINDOW_MS,
  REPORT_HIDE_THRESHOLD,
} from "../constants";
import { coarsen, distanceMeters } from "../geo";
import { randomId } from "../identity";
import { moderate } from "../moderation";
import type { Conversation, Inbox, Member, Message, Persona, Pin, PinSummary } from "../types";
import { hub } from "./hub";
import { repo } from "./repo";
import { ambientLine, seedAround } from "./seed";
import { withinZone } from "./validate";

export type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): { ok: false; status: number; error: string } => ({ ok: false, status, error });

/** Demo seeding and ambient bot chatter. On by default; set PINCHAT_DEMO=0 for real launches. */
const DEMO = process.env.PINCHAT_DEMO !== "0";

export const GROUP_TITLE_MIN = 3;
export const GROUP_TITLE_MAX = 40;
export const GROUP_MAX_MEMBERS = 50;
const INVITE_LIMIT = 20;
const INVITE_WINDOW_MS = 10 * 60_000;

// ---------- Background jobs ----------

const g = globalThis as unknown as { __pinchatJobs?: boolean; __pinchatInvites?: Map<string, number[]> };
function ensureJobs() {
  if (g.__pinchatJobs) return;
  g.__pinchatJobs = true;
  setInterval(() => void repo().purgeExpired(Date.now()).catch((e) => console.error("[pinchat] purge", e)), 60_000).unref?.();
  if (DEMO) setInterval(() => void ambientChatter().catch(() => {}), 18_000).unref?.();
}

// ---------- Pins ----------

function boxAround(o: { lat: number; lng: number }, meters: number) {
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.max(0.01, Math.cos((o.lat * Math.PI) / 180)));
  return { minLat: o.lat - dLat, maxLat: o.lat + dLat, minLng: o.lng - dLng, maxLng: o.lng + dLng };
}

async function summarize(pins: Pin[], now: number, origin?: { lat: number; lng: number }): Promise<PinSummary[]> {
  const stats = await repo().pinStats(pins.map((p) => p.id), now - 15 * 60_000, now);
  return pins.map((p) => {
    const s = stats.get(p.id) ?? { messageCount: 0, recentCount: 0, lastMessageAt: null };
    return { ...p, ...s, activeCount: hub().activeCount(p.id), distance: origin ? Math.round(distanceMeters(origin, p)) : undefined };
  });
}

export async function listPinsNear(lat: number, lng: number, radius: number): Promise<PinSummary[]> {
  ensureJobs();
  const now = Date.now();
  const origin = { lat, lng };
  let near = (await repo().pinsInBox(boxAround(origin, 2000), now)).filter((p) => distanceMeters(origin, p) <= 2000);

  // First visitor to an empty area gets demo pins so the map isn't blank.
  if (!near.length && DEMO) {
    const seeded = seedAround(origin, now);
    for (const { pin } of seeded) await repo().insertPin(pin);
    await repo().insertMessages(seeded.flatMap((s) => s.messages));
    near = seeded.map((s) => s.pin);
  }

  const within = near.filter((p) => distanceMeters(origin, p) <= radius);
  return (await summarize(within, now, origin)).sort(
    (a, b) => b.activeCount * 3 + b.recentCount - (a.activeCount * 3 + a.recentCount) || a.distance! - b.distance!,
  );
}

export async function getPinSummary(id: string, origin?: { lat: number; lng: number }) {
  const now = Date.now();
  const pin = await repo().getPin(id);
  if (!pin || pin.expiresAt <= now) return null;
  return (await summarize([pin], now, origin))[0];
}

export async function createPin(creator: Persona, title: string, loc: { lat: number; lng: number }): Promise<Result<PinSummary>> {
  const now = Date.now();
  if ((await repo().countPinsBy(creator.id, now - PIN_CREATE_WINDOW_MS)) >= PIN_CREATE_LIMIT) {
    return fail(429, "You've dropped a lot of pins. Try again in a few minutes.");
  }
  const verdict = moderate(title);
  if (!verdict.ok) return fail(422, verdict.reason);
  const pin: Pin = {
    id: randomId("p_"),
    title,
    // Pins sit at the creator's own position, rounded so it isn't exact.
    lat: coarsen(loc.lat),
    lng: coarsen(loc.lng),
    createdAt: now,
    expiresAt: now + PIN_TTL_MS,
    creator,
  };
  await repo().insertPin(pin);
  return { ok: true, value: (await summarize([pin], now, loc))[0] };
}

// ---------- Channels (pins and conversations) ----------

type Access = { ok: true; expiresAt: number; pin?: Pin; conversation?: Conversation } | { ok: false; status: number; error: string };

/** Who may read or post in a channel: anyone for pins (posting needs proximity), accepted members for conversations. */
export async function channelAccess(channelId: string, sessionId: string, location?: { lat: number; lng: number } | null, write = false): Promise<Access> {
  const now = Date.now();
  if (channelId.startsWith("p_")) {
    const pin = await repo().getPin(channelId);
    if (!pin || pin.expiresAt <= now) return fail(404, "This pin has expired.");
    if (write) {
      if (!location) return fail(400, "We need your location to verify you're nearby.");
      if (!withinZone(location, pin)) return fail(403, "You're too far from this pin to post here.");
    }
    return { ok: true, expiresAt: pin.expiresAt, pin };
  }
  if (channelId.startsWith("c_")) {
    const conversation = await repo().getConversation(channelId);
    if (!conversation || conversation.expiresAt <= now) return fail(404, "This chat has ended.");
    const me = conversation.members.find((m) => m.id === sessionId);
    if (!me) return fail(403, "You're not in this chat.");
    if (me.status !== "accepted") return fail(403, "Accept the invite to join this chat.");
    return { ok: true, expiresAt: conversation.expiresAt, conversation };
  }
  return fail(404, "Unknown chat.");
}

export async function postMessage(
  channelId: string,
  author: Persona,
  input: { text: string; image?: string; location: { lat: number; lng: number } | null },
): Promise<Result<Message>> {
  const access = await channelAccess(channelId, author.id, input.location, true);
  if (!access.ok) return access;

  const now = Date.now();
  // Server-side twin of the client rate limiter.
  if ((await repo().countMessagesBy(author.id, now - RATE_LIMIT_WINDOW_MS)) >= RATE_LIMIT_COUNT) {
    return fail(429, "Slow down: max 5 messages per 10 seconds.");
  }
  if (input.text) {
    const verdict = moderate(input.text);
    if (!verdict.ok) return fail(422, verdict.reason);
  }

  const message: Message = {
    id: randomId("m_"),
    channelId,
    author,
    text: input.text,
    image: input.image,
    createdAt: now,
    // A message never outlives its pin or chat.
    expiresAt: Math.min(now + MESSAGE_TTL_MS, access.expiresAt),
  };
  await repo().insertMessages([message]);
  hub().publish(channelId, { type: "message", message });
  return { ok: true, value: message };
}

export async function reportMessage(messageId: string, reporter: Persona): Promise<Result<{ hidden: boolean }>> {
  const msg = await repo().getMessage(messageId);
  if (!msg) return fail(404, "Message not found.");
  const access = await channelAccess(msg.channelId, reporter.id);
  if (!access.ok) return access;
  if (msg.author.id === reporter.id) return fail(400, "You can't report yourself.");

  const count = await repo().addReport(messageId, reporter.id);
  if (count >= REPORT_HIDE_THRESHOLD) {
    await repo().deleteMessage(messageId);
    hub().publish(msg.channelId, { type: "hide", messageId });
    return { ok: true, value: { hidden: true } };
  }
  return { ok: true, value: { hidden: false } };
}

// ---------- Identity ----------

/**
 * "Drop this identity": removes every message and photo the persona posted, everywhere,
 * leaves all its chats, and deletes the session. Pins it created stay up for the
 * people still using them until their 24h expiry.
 */
export async function deleteIdentity(me: Persona) {
  const removed = await repo().deleteMessagesBy(me.id);
  for (const r of removed) hub().publish(r.channelId, { type: "hide", messageId: r.id });
  for (const c of await repo().conversationsFor(me.id, Date.now())) await leaveConversation(c.id, me);
  await repo().deleteSession(me.id);
  return { removedMessages: removed.length };
}

// ---------- Private & group chats ----------

function takeInvite(inviterId: string) {
  const map = (g.__pinchatInvites ??= new Map<string, number[]>());
  const now = Date.now();
  const times = (map.get(inviterId) ?? []).filter((t) => now - t < INVITE_WINDOW_MS);
  if (times.length >= INVITE_LIMIT) return false;
  times.push(now);
  map.set(inviterId, times);
  return true;
}

async function liveSession(id: string) {
  const s = await repo().getSession(id);
  return s && s.expiresAt > Date.now() ? s : null;
}

export async function inbox(me: Persona): Promise<Inbox> {
  const now = Date.now();
  const all = await repo().conversationsFor(me.id, now);
  const accepted = all.filter((c) => c.members.find((m) => m.id === me.id)?.status === "accepted");
  const last = await repo().lastMessages(accepted.map((c) => c.id), now);
  return {
    conversations: accepted
      .map((c) => {
        const m = last.get(c.id);
        return { ...c, lastMessage: m ? { text: m.text || "📷 Photo", handle: m.author.handle, createdAt: m.createdAt } : null };
      })
      .sort((a, b) => (b.lastMessage?.createdAt ?? b.createdAt) - (a.lastMessage?.createdAt ?? a.createdAt)),
    invites: all
      .filter((c) => c.members.find((m) => m.id === me.id)?.status === "pending")
      .map((c) => {
        const mine = c.members.find((m) => m.id === me.id)!;
        const from = c.members.find((m) => m.id === mine.invitedBy);
        return { conversation: c, from: from ? { id: from.id, handle: from.handle, color: from.color } : null };
      }),
  };
}

export async function getConversation(id: string, me: Persona): Promise<Result<{ conversation: Conversation; messages: Message[] }>> {
  const c = await repo().getConversation(id);
  if (!c || c.expiresAt <= Date.now()) return fail(404, "This chat has ended.");
  const mine = c.members.find((m) => m.id === me.id);
  if (!mine) return fail(403, "You're not in this chat.");
  const messages = mine.status === "accepted" ? await repo().listMessages(id, Date.now()) : [];
  return { ok: true, value: { conversation: c, messages } };
}

/** Starts (or reopens) a 1-to-1 chat. The other person must accept before it opens. */
export async function startDirect(me: Persona, otherId: string): Promise<Result<Conversation>> {
  if (otherId === me.id) return fail(400, "You can't chat with yourself.");
  const other = await liveSession(otherId);
  if (!other) return fail(404, "That persona has expired.");
  const now = Date.now();

  const existing = await repo().findDirect(me.id, otherId, now);
  if (existing) {
    const mine = existing.members.find((m) => m.id === me.id)!;
    // They already invited me: starting a chat back counts as accepting.
    if (mine.status === "pending") {
      await repo().upsertMember(existing.id, { ...mine, status: "accepted" });
      return { ok: true, value: (await repo().getConversation(existing.id))! };
    }
    return { ok: true, value: existing };
  }

  if (!takeInvite(me.id)) return fail(429, "You've sent a lot of invites. Try again in a few minutes.");
  const conv = { id: randomId("c_"), kind: "direct" as const, title: "", ownerId: me.id, createdAt: now, expiresAt: now + MESSAGE_TTL_MS };
  const members: Member[] = [
    { ...me, status: "accepted", invitedBy: null },
    { id: other.id, handle: other.handle, color: other.color, status: "pending", invitedBy: me.id },
  ];
  await repo().insertConversation(conv, members);
  return { ok: true, value: { ...conv, members } };
}

export async function createGroup(me: Persona, rawTitle: string, inviteIds: string[]): Promise<Result<Conversation>> {
  const title = rawTitle.replace(/\s+/g, " ").trim();
  if (title.length < GROUP_TITLE_MIN || title.length > GROUP_TITLE_MAX) {
    return fail(400, `Group names are ${GROUP_TITLE_MIN}–${GROUP_TITLE_MAX} characters.`);
  }
  const verdict = moderate(title);
  if (!verdict.ok) return fail(422, verdict.reason);
  const now = Date.now();
  const conv = { id: randomId("c_"), kind: "group" as const, title, ownerId: me.id, createdAt: now, expiresAt: now + MESSAGE_TTL_MS };
  await repo().insertConversation(conv, [{ ...me, status: "accepted", invitedBy: null }]);
  for (const id of inviteIds.slice(0, GROUP_MAX_MEMBERS - 1)) await inviteToGroup(conv.id, me, id);
  return { ok: true, value: (await repo().getConversation(conv.id))! };
}

export async function inviteToGroup(convId: string, me: Persona, targetId: string): Promise<Result<Conversation>> {
  const c = await repo().getConversation(convId);
  if (!c || c.expiresAt <= Date.now()) return fail(404, "This chat has ended.");
  if (c.kind !== "group") return fail(400, "Only groups can have more people.");
  if (c.members.find((m) => m.id === me.id)?.status !== "accepted") return fail(403, "You're not in this group.");
  if (c.members.some((m) => m.id === targetId)) return fail(409, "They're already in this group or invited.");
  if (c.members.length >= GROUP_MAX_MEMBERS) return fail(400, `Groups are limited to ${GROUP_MAX_MEMBERS} people.`);
  const target = await liveSession(targetId);
  if (!target) return fail(404, "That persona has expired.");
  if (!takeInvite(me.id)) return fail(429, "You've sent a lot of invites. Try again in a few minutes.");

  await repo().upsertMember(convId, { id: target.id, handle: target.handle, color: target.color, status: "pending", invitedBy: me.id });
  const updated = (await repo().getConversation(convId))!;
  hub().publish(convId, { type: "members", members: updated.members });
  return { ok: true, value: updated };
}

export async function respondToInvite(convId: string, me: Persona, accept: boolean): Promise<Result<Conversation | null>> {
  const c = await repo().getConversation(convId);
  if (!c || c.expiresAt <= Date.now()) return fail(404, "This chat has ended.");
  const mine = c.members.find((m) => m.id === me.id);
  if (!mine || mine.status !== "pending") return fail(400, "There's no invite to answer.");

  if (accept) {
    await repo().upsertMember(convId, { ...mine, status: "accepted" });
    const updated = (await repo().getConversation(convId))!;
    hub().publish(convId, { type: "members", members: updated.members });
    return { ok: true, value: updated };
  }
  await leaveConversation(convId, me);
  return { ok: true, value: null };
}

export async function leaveConversation(convId: string, me: Persona): Promise<Result<null>> {
  const c = await repo().getConversation(convId);
  if (!c) return fail(404, "This chat has ended.");
  if (!c.members.some((m) => m.id === me.id)) return fail(403, "You're not in this chat.");
  const rest = c.members.filter((m) => m.id !== me.id);
  // A private chat ends when either person leaves; a group ends when nobody accepted is left.
  if (c.kind === "direct" || !rest.some((m) => m.status === "accepted")) {
    await repo().deleteConversation(convId);
    hub().publish(convId, { type: "expired" });
  } else {
    await repo().removeMember(convId, me.id);
    hub().publish(convId, { type: "members", members: rest });
  }
  return { ok: true, value: null };
}

// ---------- Demo ambience ----------

/** Occasionally posts from demo personas in seeded pins that someone is watching. */
async function ambientChatter() {
  for (const id of hub().watchedChannels()) {
    if (!id.startsWith("p_") || Math.random() > 0.4) continue;
    const pin = await repo().getPin(id);
    if (!pin?.seeded) continue;
    const { author, text } = ambientLine(pin);
    const now = Date.now();
    const message: Message = { id: randomId("m_"), channelId: pin.id, author, text, createdAt: now, expiresAt: Math.min(now + MESSAGE_TTL_MS, pin.expiresAt) };
    await repo().insertMessages([message]);
    hub().publish(pin.id, { type: "message", message });
  }
}
