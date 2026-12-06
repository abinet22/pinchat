import type { Conversation, Member, Message, Pin } from "../../types";
import type { Box, PinStats, Repo, SessionRecord } from "./types";

type ConvRow = Omit<Conversation, "members">;

/** Single-process store for local development. Data is lost on restart. */
export class MemoryRepo implements Repo {
  readonly kind = "memory" as const;
  private sessions = new Map<string, SessionRecord>();
  private pins = new Map<string, Pin>();
  private messages = new Map<string, Message>();
  private byChannel = new Map<string, string[]>();
  private reports = new Map<string, Set<string>>();
  private convs = new Map<string, ConvRow>();
  private members = new Map<string, Map<string, Member>>();

  async getSession(id: string) {
    return this.sessions.get(id) ?? null;
  }
  async insertSession(s: SessionRecord) {
    this.sessions.set(s.id, s);
  }
  async deleteSession(id: string) {
    this.sessions.delete(id);
  }
  async countSessionsByTg(tgHash: string, since: number) {
    let n = 0;
    for (const s of this.sessions.values()) if (s.tgHash === tgHash && s.createdAt >= since) n++;
    return n;
  }

  async pinsInBox(b: Box, now: number) {
    return [...this.pins.values()].filter(
      (p) => p.expiresAt > now && p.lat >= b.minLat && p.lat <= b.maxLat && p.lng >= b.minLng && p.lng <= b.maxLng,
    );
  }
  async getPin(id: string) {
    return this.pins.get(id) ?? null;
  }
  async insertPin(pin: Pin) {
    this.pins.set(pin.id, pin);
  }
  async countPinsBy(creatorId: string, since: number) {
    let n = 0;
    for (const p of this.pins.values()) if (p.creator.id === creatorId && p.createdAt >= since && !p.seeded) n++;
    return n;
  }
  async pinStats(pinIds: string[], recentSince: number, now: number) {
    const out = new Map<string, PinStats>();
    for (const id of pinIds) {
      const msgs = (this.byChannel.get(id) ?? []).map((m) => this.messages.get(m)!).filter((m) => m && m.expiresAt > now);
      out.set(id, {
        messageCount: msgs.length,
        recentCount: msgs.filter((m) => m.createdAt >= recentSince).length,
        lastMessageAt: msgs.length ? Math.max(...msgs.map((m) => m.createdAt)) : null,
      });
    }
    return out;
  }

  async listMessages(channelId: string, now: number) {
    return (this.byChannel.get(channelId) ?? [])
      .map((id) => this.messages.get(id))
      .filter((m): m is Message => !!m && m.expiresAt > now)
      .sort((a, b) => a.createdAt - b.createdAt);
  }
  async getMessage(id: string) {
    return this.messages.get(id) ?? null;
  }
  async insertMessages(messages: Message[]) {
    for (const m of messages) {
      this.messages.set(m.id, m);
      const list = this.byChannel.get(m.channelId) ?? [];
      list.push(m.id);
      this.byChannel.set(m.channelId, list);
    }
  }
  async deleteMessage(id: string) {
    const m = this.messages.get(id);
    if (!m) return;
    this.messages.delete(id);
    this.reports.delete(id);
    const list = this.byChannel.get(m.channelId);
    if (list) this.byChannel.set(m.channelId, list.filter((x) => x !== id));
  }
  async deleteMessagesBy(authorId: string) {
    const removed = [...this.messages.values()].filter((m) => m.author.id === authorId).map((m) => ({ id: m.id, channelId: m.channelId }));
    for (const r of removed) await this.deleteMessage(r.id);
    return removed;
  }
  async countMessagesBy(authorId: string, since: number) {
    let n = 0;
    for (const m of this.messages.values()) if (m.author.id === authorId && m.createdAt >= since) n++;
    return n;
  }
  async lastMessages(channelIds: string[], now: number) {
    const out = new Map<string, Message>();
    for (const id of channelIds) {
      const list = await this.listMessages(id, now);
      if (list.length) out.set(id, list[list.length - 1]);
    }
    return out;
  }

  async addReport(messageId: string, reporterId: string) {
    const set = this.reports.get(messageId) ?? new Set<string>();
    set.add(reporterId);
    this.reports.set(messageId, set);
    return set.size;
  }

  async insertConversation(c: ConvRow, members: Member[]) {
    this.convs.set(c.id, c);
    this.members.set(c.id, new Map(members.map((m) => [m.id, m])));
  }
  async getConversation(id: string) {
    const c = this.convs.get(id);
    if (!c) return null;
    return { ...c, members: [...(this.members.get(id)?.values() ?? [])] };
  }
  async conversationsFor(sessionId: string, now: number) {
    const out: Conversation[] = [];
    for (const [id, mem] of this.members) {
      const c = this.convs.get(id);
      if (c && c.expiresAt > now && mem.has(sessionId)) out.push({ ...c, members: [...mem.values()] });
    }
    return out;
  }
  async findDirect(a: string, b: string, now: number) {
    for (const c of await this.conversationsFor(a, now)) {
      if (c.kind === "direct" && c.members.some((m) => m.id === b)) return c;
    }
    return null;
  }
  async upsertMember(conversationId: string, member: Member) {
    const mem = this.members.get(conversationId);
    if (mem) mem.set(member.id, member);
  }
  async removeMember(conversationId: string, sessionId: string) {
    this.members.get(conversationId)?.delete(sessionId);
  }
  async deleteConversation(id: string) {
    this.convs.delete(id);
    this.members.delete(id);
    for (const mid of this.byChannel.get(id) ?? []) {
      this.messages.delete(mid);
      this.reports.delete(mid);
    }
    this.byChannel.delete(id);
  }

  async purgeExpired(now: number) {
    for (const [id, s] of this.sessions) if (s.expiresAt <= now) this.sessions.delete(id);
    for (const [id, p] of this.pins) if (p.expiresAt <= now) this.pins.delete(id);
    for (const [id, c] of this.convs) if (c.expiresAt <= now) await this.deleteConversation(id);
    for (const [id, m] of this.messages) if (m.expiresAt <= now) await this.deleteMessage(id);
    for (const [ch, list] of this.byChannel) if (!list.length) this.byChannel.delete(ch);
  }
}
