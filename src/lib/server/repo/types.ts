import type { Conversation, Member, Message, Persona, Pin } from "../../types";

export type SessionRecord = Persona & {
  secretHash: string;
  tgHash: string | null;
  createdAt: number;
  expiresAt: number;
};

export type Box = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export type PinStats = { messageCount: number; recentCount: number; lastMessageAt: number | null };

/**
 * Storage only: no business rules. Two implementations: in-memory (dev, no
 * setup) and Supabase (shared by web, Telegram and mobile clients).
 */
export interface Repo {
  readonly kind: "memory" | "supabase";

  getSession(id: string): Promise<SessionRecord | null>;
  insertSession(s: SessionRecord): Promise<void>;
  deleteSession(id: string): Promise<void>;
  countSessionsByTg(tgHash: string, since: number): Promise<number>;

  pinsInBox(box: Box, now: number): Promise<Pin[]>;
  getPin(id: string): Promise<Pin | null>;
  insertPin(pin: Pin): Promise<void>;
  countPinsBy(creatorId: string, since: number): Promise<number>;
  pinStats(pinIds: string[], recentSince: number, now: number): Promise<Map<string, PinStats>>;

  listMessages(channelId: string, now: number): Promise<Message[]>;
  getMessage(id: string): Promise<Message | null>;
  insertMessages(messages: Message[]): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  /** Deletes every message by an author; returns what was removed so clients can be told. */
  deleteMessagesBy(authorId: string): Promise<{ id: string; channelId: string }[]>;
  countMessagesBy(authorId: string, since: number): Promise<number>;
  lastMessages(channelIds: string[], now: number): Promise<Map<string, Message>>;

  /** Records a report; returns the number of unique reporters. */
  addReport(messageId: string, reporterId: string): Promise<number>;

  insertConversation(c: Omit<Conversation, "members">, members: Member[]): Promise<void>;
  getConversation(id: string): Promise<Conversation | null>;
  /** Conversations the session belongs to, accepted or pending. */
  conversationsFor(sessionId: string, now: number): Promise<Conversation[]>;
  findDirect(a: string, b: string, now: number): Promise<Conversation | null>;
  upsertMember(conversationId: string, member: Member): Promise<void>;
  removeMember(conversationId: string, sessionId: string): Promise<void>;
  deleteConversation(id: string): Promise<void>;

  purgeExpired(now: number): Promise<void>;
}
