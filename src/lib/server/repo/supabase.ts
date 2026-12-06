import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Conversation, ConversationKind, Member, MemberStatus, Message, Pin } from "../../types";
import type { Box, PinStats, Repo, SessionRecord } from "./types";

/* Row shapes, matching supabase/migrations/0001_init.sql. Timestamps are epoch ms. */
type SessionRow = { id: string; handle: string; color: string; secret_hash: string; tg_hash: string | null; created_at: number; expires_at: number };
type PinRow = {
  id: string; title: string; lat: number; lng: number; creator_id: string; creator_handle: string; creator_color: string;
  seeded: boolean; created_at: number; expires_at: number;
};
type MessageRow = {
  id: string; channel_id: string; author_id: string; author_handle: string; author_color: string;
  text: string; image: string | null; created_at: number; expires_at: number;
};
type MemberRow = { conversation_id: string; session_id: string; handle: string; color: string; status: MemberStatus; invited_by: string | null };
type ConvRow = { id: string; kind: ConversationKind; title: string; owner_id: string; created_at: number; expires_at: number; conversation_members?: MemberRow[] };

const toSession = (r: SessionRow): SessionRecord => ({
  id: r.id, handle: r.handle, color: r.color, secretHash: r.secret_hash, tgHash: r.tg_hash, createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
});
const toPin = (r: PinRow): Pin => ({
  id: r.id, title: r.title, lat: r.lat, lng: r.lng, createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
  creator: { id: r.creator_id, handle: r.creator_handle, color: r.creator_color }, seeded: r.seeded || undefined,
});
const toMessage = (r: MessageRow): Message => ({
  id: r.id, channelId: r.channel_id, author: { id: r.author_id, handle: r.author_handle, color: r.author_color },
  text: r.text, image: r.image ?? undefined, createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
});
const toMember = (r: MemberRow): Member => ({ id: r.session_id, handle: r.handle, color: r.color, status: r.status, invitedBy: r.invited_by });
const toConv = (r: ConvRow): Conversation => ({
  id: r.id, kind: r.kind, title: r.title, ownerId: r.owner_id, createdAt: Number(r.created_at), expiresAt: Number(r.expires_at),
  members: (r.conversation_members ?? []).map(toMember),
});

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`Supabase ${what}: ${res.error.message}`);
  return res.data;
}

/**
 * Server-side Supabase access with the service-role key. Row-level security is
 * enabled with no public policies, so browsers can never reach the tables directly;
 * every read and write goes through PinChat's API and its safety checks.
 */
export class SupabaseRepo implements Repo {
  readonly kind = "supabase" as const;
  readonly db: SupabaseClient;

  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async getSession(id: string) {
    const data = check(await this.db.from("sessions").select("*").eq("id", id).maybeSingle<SessionRow>(), "getSession");
    return data ? toSession(data) : null;
  }
  async insertSession(s: SessionRecord) {
    check(
      await this.db.from("sessions").insert({
        id: s.id, handle: s.handle, color: s.color, secret_hash: s.secretHash, tg_hash: s.tgHash, created_at: s.createdAt, expires_at: s.expiresAt,
      }),
      "insertSession",
    );
  }
  async deleteSession(id: string) {
    check(await this.db.from("sessions").delete().eq("id", id), "deleteSession");
  }
  async countSessionsByTg(tgHash: string, since: number) {
    const res = await this.db.from("sessions").select("id", { count: "exact", head: true }).eq("tg_hash", tgHash).gte("created_at", since);
    check(res, "countSessionsByTg");
    return res.count ?? 0;
  }

  async pinsInBox(b: Box, now: number) {
    const data = check(
      await this.db.from("pins").select("*").gt("expires_at", now)
        .gte("lat", b.minLat).lte("lat", b.maxLat).gte("lng", b.minLng).lte("lng", b.maxLng).limit(500),
      "pinsInBox",
    );
    return (data as PinRow[]).map(toPin);
  }
  async getPin(id: string) {
    const data = check(await this.db.from("pins").select("*").eq("id", id).maybeSingle<PinRow>(), "getPin");
    return data ? toPin(data) : null;
  }
  async insertPin(p: Pin) {
    check(
      await this.db.from("pins").insert({
        id: p.id, title: p.title, lat: p.lat, lng: p.lng, creator_id: p.creator.id, creator_handle: p.creator.handle,
        creator_color: p.creator.color, seeded: !!p.seeded, created_at: p.createdAt, expires_at: p.expiresAt,
      }),
      "insertPin",
    );
  }
  async countPinsBy(creatorId: string, since: number) {
    const res = await this.db.from("pins").select("id", { count: "exact", head: true }).eq("creator_id", creatorId).eq("seeded", false).gte("created_at", since);
    check(res, "countPinsBy");
    return res.count ?? 0;
  }
  async pinStats(pinIds: string[], recentSince: number, now: number) {
    const out = new Map<string, PinStats>();
    if (!pinIds.length) return out;
    const data = check(
      await this.db.rpc("pin_stats", { pin_ids: pinIds, recent_since: recentSince, now_ms: now }),
      "pinStats",
    ) as { channel_id: string; message_count: number; recent_count: number; last_message_at: number | null }[];
    for (const r of data) {
      out.set(r.channel_id, {
        messageCount: Number(r.message_count),
        recentCount: Number(r.recent_count),
        lastMessageAt: r.last_message_at === null ? null : Number(r.last_message_at),
      });
    }
    return out;
  }

  async listMessages(channelId: string, now: number) {
    const data = check(
      await this.db.from("messages").select("*").eq("channel_id", channelId).gt("expires_at", now).order("created_at", { ascending: true }).limit(500),
      "listMessages",
    );
    return (data as MessageRow[]).map(toMessage);
  }
  async getMessage(id: string) {
    const data = check(await this.db.from("messages").select("*").eq("id", id).maybeSingle<MessageRow>(), "getMessage");
    return data ? toMessage(data) : null;
  }
  async insertMessages(messages: Message[]) {
    if (!messages.length) return;
    check(
      await this.db.from("messages").insert(
        messages.map((m) => ({
          id: m.id, channel_id: m.channelId, author_id: m.author.id, author_handle: m.author.handle, author_color: m.author.color,
          text: m.text, image: m.image ?? null, created_at: m.createdAt, expires_at: m.expiresAt,
        })),
      ),
      "insertMessages",
    );
  }
  async deleteMessage(id: string) {
    check(await this.db.from("messages").delete().eq("id", id), "deleteMessage");
  }
  async deleteMessagesBy(authorId: string) {
    const data = check(await this.db.from("messages").delete().eq("author_id", authorId).select("id, channel_id"), "deleteMessagesBy");
    return (data as { id: string; channel_id: string }[]).map((r) => ({ id: r.id, channelId: r.channel_id }));
  }
  async countMessagesBy(authorId: string, since: number) {
    const res = await this.db.from("messages").select("id", { count: "exact", head: true }).eq("author_id", authorId).gte("created_at", since);
    check(res, "countMessagesBy");
    return res.count ?? 0;
  }
  async lastMessages(channelIds: string[], now: number) {
    const out = new Map<string, Message>();
    if (!channelIds.length) return out;
    const data = check(await this.db.rpc("last_messages", { channel_ids: channelIds, now_ms: now }), "lastMessages") as MessageRow[];
    for (const r of data) out.set(r.channel_id, toMessage(r));
    return out;
  }

  async addReport(messageId: string, reporterId: string) {
    check(
      await this.db.from("reports").upsert({ message_id: messageId, reporter_id: reporterId, created_at: Date.now() }, { onConflict: "message_id,reporter_id", ignoreDuplicates: true }),
      "addReport",
    );
    const res = await this.db.from("reports").select("reporter_id", { count: "exact", head: true }).eq("message_id", messageId);
    check(res, "countReports");
    return res.count ?? 0;
  }

  async insertConversation(c: Omit<Conversation, "members">, members: Member[]) {
    check(
      await this.db.from("conversations").insert({ id: c.id, kind: c.kind, title: c.title, owner_id: c.ownerId, created_at: c.createdAt, expires_at: c.expiresAt }),
      "insertConversation",
    );
    if (members.length) {
      check(await this.db.from("conversation_members").insert(members.map((m) => memberRow(c.id, m))), "insertMembers");
    }
  }
  async getConversation(id: string) {
    const data = check(
      await this.db.from("conversations").select("*, conversation_members(*)").eq("id", id).maybeSingle<ConvRow>(),
      "getConversation",
    );
    return data ? toConv(data) : null;
  }
  async conversationsFor(sessionId: string, now: number) {
    const ids = check(await this.db.from("conversation_members").select("conversation_id").eq("session_id", sessionId), "memberships") as {
      conversation_id: string;
    }[];
    if (!ids.length) return [];
    const data = check(
      await this.db.from("conversations").select("*, conversation_members(*)").in("id", ids.map((r) => r.conversation_id)).gt("expires_at", now),
      "conversationsFor",
    );
    return (data as ConvRow[]).map(toConv);
  }
  async findDirect(a: string, b: string, now: number) {
    return (await this.conversationsFor(a, now)).find((c) => c.kind === "direct" && c.members.some((m) => m.id === b)) ?? null;
  }
  async upsertMember(conversationId: string, m: Member) {
    check(await this.db.from("conversation_members").upsert(memberRow(conversationId, m), { onConflict: "conversation_id,session_id" }), "upsertMember");
  }
  async removeMember(conversationId: string, sessionId: string) {
    check(await this.db.from("conversation_members").delete().eq("conversation_id", conversationId).eq("session_id", sessionId), "removeMember");
  }
  async deleteConversation(id: string) {
    check(await this.db.from("messages").delete().eq("channel_id", id), "deleteConversationMessages");
    check(await this.db.from("conversations").delete().eq("id", id), "deleteConversation");
  }

  async purgeExpired(now: number) {
    // pg_cron does this in the database every 5 minutes; this is a backstop.
    check(await this.db.rpc("purge_expired", { now_ms: now }), "purgeExpired");
  }
}

function memberRow(conversationId: string, m: Member): MemberRow & { created_at: number } {
  return { conversation_id: conversationId, session_id: m.id, handle: m.handle, color: m.color, status: m.status, invited_by: m.invitedBy, created_at: Date.now() };
}
