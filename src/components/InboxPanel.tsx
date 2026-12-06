"use client";
import { useState } from "react";
import { formatAgo, formatTimeLeft } from "@/lib/format";
import type { Inbox, Persona } from "@/lib/types";
import Avatar from "./Avatar";
import { conversationTitle } from "./ChatRoom";

type Props = {
  inbox: Inbox;
  loaded: boolean;
  me: Persona;
  now: number;
  blocked: string[];
  onBack: () => void;
  onOpen: (conversationId: string) => void;
  onRespond: (conversationId: string, accept: boolean) => Promise<void>;
  onCreateGroup: (title: string) => Promise<void>;
};

export default function InboxPanel({ inbox, loaded, me, now, blocked, onBack, onOpen, onRespond, onCreateGroup }: Props) {
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const invites = inbox.invites.filter((i) => !i.from || !blocked.includes(i.from.id));

  async function respond(id: string, accept: boolean) {
    setBusy(id);
    try {
      await onRespond(id, accept);
    } finally {
      setBusy(null);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 3 || busy) return;
    setBusy("new");
    try {
      await onCreateGroup(title.trim());
      setTitle("");
      setCreating(false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-panel" aria-label="Chats">
      <header className="flex items-center gap-3 border-b border-line px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onBack} aria-label="Back to pins" className="grid h-9 w-9 place-items-center rounded-xl text-muted hover:bg-panel-2 hover:text-text">
          ←
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-extrabold tracking-tight">Chats</h2>
          <p className="font-mono text-[11px] text-muted">Private &amp; group. Gone in 24h.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="rounded-xl border border-accent/40 px-3 py-2 text-sm font-semibold text-accent hover:bg-accent hover:text-accent-ink"
        >
          + New group
        </button>
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2">
        {creating && (
          <form onSubmit={create} className="animate-rise mb-3 rounded-2xl border border-line bg-panel-2 p-3">
            <label className="block text-xs font-medium uppercase tracking-wider text-muted" htmlFor="group-title">
              Group name
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="group-title"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 40))}
                placeholder="Row F crew, Study buddies…"
                className="min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 py-2 outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={title.trim().length < 3 || busy === "new"}
                className="rounded-xl bg-accent px-4 font-bold text-accent-ink disabled:opacity-40"
              >
                Create
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">Then invite people you&apos;ve seen in pins. They join when they accept.</p>
          </form>
        )}

        {invites.length > 0 && (
          <div className="mb-3">
            <h3 className="px-2 pb-1.5 pt-1 text-xs font-medium uppercase tracking-wider text-accent">
              Invites · {invites.length}
            </h3>
            <ul className="space-y-1.5">
              {invites.map(({ conversation: c, from }) => (
                <li key={c.id} className="animate-rise rounded-2xl border border-accent/30 bg-accent/5 p-3">
                  <div className="flex items-center gap-3">
                    {from && <Avatar persona={from} size={36} />}
                    <div className="min-w-0 flex-1 text-sm leading-snug">
                      <span className="font-semibold" style={{ color: from?.color }}>
                        {from?.handle ?? "Someone"}
                      </span>{" "}
                      {c.kind === "direct" ? (
                        "wants to chat privately"
                      ) : (
                        <>
                          invited you to <span className="font-semibold">#{c.title}</span>
                          <span className="text-muted"> · {c.members.filter((m) => m.status === "accepted").length} in group</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() => respond(c.id, true)}
                      className="flex-1 rounded-xl bg-accent py-2 text-sm font-bold text-accent-ink disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() => respond(c.id, false)}
                      className="flex-1 rounded-xl border border-line py-2 text-sm font-semibold text-muted hover:text-text disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!loaded && <div className="h-16 animate-pulse rounded-2xl bg-panel-2" />}

        {loaded && inbox.conversations.length === 0 && invites.length === 0 && !creating && (
          <div className="px-6 py-12 text-center">
            <div className="font-display text-xl font-extrabold">No chats yet</div>
            <p className="mx-auto mt-2 max-w-xs text-sm text-muted">
              In any pin, tap someone&apos;s name (or long-press their message) and choose <b className="text-text">Private chat</b>. Or
              start a group and invite people.
            </p>
          </div>
        )}

        {inbox.conversations.length > 0 && (
          <ul className="space-y-1">
            {inbox.conversations.map((c) => {
              const other = c.kind === "direct" ? c.members.find((m) => m.id !== me.id) : undefined;
              const waiting = other?.status === "pending";
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-panel-2">
                    {other ? (
                      <Avatar persona={other} size={40} />
                    ) : (
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel-2 font-display text-lg font-extrabold text-accent">
                        #
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-semibold">{conversationTitle(c, me.id)}</span>
                        <span className="shrink-0 font-mono text-[10px] text-muted">
                          {c.lastMessage ? formatAgo(c.lastMessage.createdAt, now) : formatTimeLeft(c.expiresAt - now)}
                        </span>
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {waiting
                          ? "Waiting for them to accept…"
                          : c.lastMessage
                            ? `${c.lastMessage.handle === me.handle ? "You" : c.lastMessage.handle}: ${c.lastMessage.text}`
                            : c.kind === "group"
                              ? `${c.members.filter((m) => m.status === "accepted").length} in group`
                              : "Say hello"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
