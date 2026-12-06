export type Persona = {
  /** Public, random session id. Used for blocking and invites; never tied to a real identity. */
  id: string;
  handle: string;
  color: string;
};

export type Session = Persona & {
  /** Never leaves this device except to authenticate requests. */
  secret: string;
  createdAt: number;
  expiresAt: number;
};

export type Pin = {
  id: string;
  title: string;
  lat: number;
  lng: number;
  createdAt: number;
  expiresAt: number;
  creator: Persona;
  seeded?: boolean;
};

export type PinSummary = Pin & {
  activeCount: number;
  messageCount: number;
  /** Messages in the last 15 minutes: the "velocity" signal. */
  recentCount: number;
  lastMessageAt: number | null;
  distance?: number;
};

export type Message = {
  id: string;
  /** A pin id (p_…) or a conversation id (c_…). */
  channelId: string;
  author: Persona;
  text: string;
  image?: string;
  createdAt: number;
  expiresAt: number;
};

export type ConversationKind = "direct" | "group";
export type MemberStatus = "pending" | "accepted";

export type Member = Persona & { status: MemberStatus; invitedBy: string | null };

export type Conversation = {
  id: string;
  kind: ConversationKind;
  title: string;
  ownerId: string;
  createdAt: number;
  expiresAt: number;
  members: Member[];
};

export type ConversationSummary = Conversation & {
  lastMessage: { text: string; handle: string; createdAt: number } | null;
};

export type Inbox = {
  /** Conversations you're an accepted member of. */
  conversations: ConversationSummary[];
  /** Conversations you've been invited to and haven't answered. */
  invites: { conversation: Conversation; from: Persona | null }[];
};

export type StreamEvent =
  | { type: "hello"; activeCount: number }
  | { type: "message"; message: Message }
  | { type: "hide"; messageId: string }
  | { type: "presence"; activeCount: number }
  | { type: "members"; members: Member[] }
  | { type: "expired" };

export type RadiusOption = 100 | 500 | 2000;
