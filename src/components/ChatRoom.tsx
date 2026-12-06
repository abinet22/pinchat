"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRateLimit } from "@/hooks/useRateLimit";
import { api, ApiError, errorText, streamUrl } from "@/lib/api";
import { MAX_MESSAGE_CHARS, PIN_ZONE_METERS } from "@/lib/constants";
import { formatClock, formatTimeLeft } from "@/lib/format";
import { distanceMeters, formatDistance } from "@/lib/geo";
import { compressImage } from "@/lib/image";
import { haptic } from "@/lib/telegram";
import type { Conversation, Member, Message, Persona, PinSummary, StreamEvent } from "@/lib/types";
import Avatar from "./Avatar";

type Notify = (text: string, tone?: "info" | "error") => void;

type Props = {
  /** A pin id (p_…) or a conversation id (c_…). */
  channelId: string;
  initialPin?: PinSummary;
  me: Persona;
  coords: { lat: number; lng: number };
  blocked: string[];
  now: number;
  /** Your groups, offered in "Invite to group". */
  groups: Conversation[];
  onBlock: (p: Persona) => void;
  onClose: () => void;
  notify: Notify;
  onStartDirect: (p: Persona) => void;
  onInviteToGroup: (groupId: string, p: Persona) => void;
  onSeen: (people: Persona[]) => void;
  onOpenInvitePicker: (c: Conversation) => void;
  onLeft: () => void;
};

type Status = "loading" | "ready" | "gone" | "error";

function merge(a: Message[], b: Message[]) {
  const map = new Map<string, Message>();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.createdAt - y.createdAt);
}

export function conversationTitle(c: Conversation, meId: string) {
  if (c.kind === "group") return c.title;
  return c.members.find((m) => m.id !== meId)?.handle ?? "Private chat";
}

export default function ChatRoom(props: Props) {
  const { channelId, initialPin, me, coords, blocked, now, groups, onBlock, onClose, notify } = props;
  const isPin = channelId.startsWith("p_");

  const [pin, setPin] = useState<PinSummary | null>(initialPin ?? null);
  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [active, setActive] = useState(initialPin?.activeCount ?? 0);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [menuFor, setMenuFor] = useState<Message | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [generation, setGeneration] = useState(0);

  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [sending, setSending] = useState(false);
  const { take, cooldown } = useRateLimit();

  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const coordsRef = useRef(coords);
  const statusRef = useRef<Status>("loading");
  useEffect(() => {
    coordsRef.current = coords;
  }, [coords]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // ---------- Live stream ----------
  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        let fresh: Message[];
        if (isPin) {
          const { lat, lng } = coordsRef.current;
          const data = await api<{ pin: PinSummary; messages: Message[] }>(`/api/pins/${channelId}?lat=${lat}&lng=${lng}`);
          if (cancelled) return;
          setPin(data.pin);
          fresh = data.messages;
        } else {
          const data = await api<{ conversation: Conversation; messages: Message[] }>(`/api/conversations/${channelId}`);
          if (cancelled) return;
          setConv(data.conversation);
          fresh = data.messages;
        }
        const last = fresh.at(-1)?.createdAt ?? 0;
        setMessages((prev) => merge(fresh, prev.filter((m) => m.createdAt > last)));
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) setStatus("gone");
        else setStatus((s) => (s === "ready" ? s : "error"));
      }
    };

    const es = new EventSource(streamUrl(channelId));
    es.onmessage = (e) => {
      const ev = JSON.parse(e.data) as StreamEvent;
      switch (ev.type) {
        case "hello":
          // Fires on first connect and every reconnect: resync the feed.
          setActive(ev.activeCount);
          load();
          break;
        case "message":
          setMessages((prev) => merge(prev, [ev.message]));
          break;
        case "hide":
          setMessages((prev) => prev.filter((m) => m.id !== ev.messageId));
          break;
        case "presence":
          setActive(ev.activeCount);
          break;
        case "members":
          setConv((c) => (c ? { ...c, members: ev.members } : c));
          break;
        case "expired":
          setStatus("gone");
          es.close();
          break;
      }
    };
    es.onerror = () => {
      // The browser retries on its own unless the server refused the stream
      // (e.g. it restarted and forgot our session). Then: resync, re-register, reconnect.
      if (es.readyState !== EventSource.CLOSED) return;
      load().then(() => {
        if (!cancelled && statusRef.current !== "gone") retry = setTimeout(() => setGeneration((n) => n + 1), 3000);
      });
    };

    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      es.close();
    };
  }, [channelId, isPin, generation]);

  // Let the app remember who's around, for the group invite picker.
  const { onSeen } = props;
  useEffect(() => {
    const seen = new Map<string, Persona>();
    for (const m of messages) if (m.author.id !== me.id) seen.set(m.author.id, m.author);
    if (seen.size) onSeen([...seen.values()]);
  }, [messages, me.id, onSeen]);

  // ---------- Scrolling ----------
  const visible = messages.filter((m) => !blocked.includes(m.author.id) && !hidden.has(m.id));
  const lastId = visible.at(-1)?.id;
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId, status]);

  const onScroll = () => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  // ---------- Composer ----------
  const distance = isPin && pin ? distanceMeters(coords, pin) : 0;
  const canPost = isPin ? distance <= PIN_ZONE_METERS : true;
  const over = text.length > MAX_MESSAGE_CHARS;

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setProcessing(true);
    try {
      setImage(await compressImage(file));
    } catch (err) {
      notify(errorText(err, "Couldn't use that photo."), "error");
    } finally {
      setProcessing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function send() {
    const body = text.trim();
    if ((!body && !image) || sending || processing || over) return;
    if (!canPost) return notify("You're too far away to post here. You can still read along.", "error");
    if (!take()) return notify("Slow down: max 5 messages every 10 seconds.", "error");
    setSending(true);
    stick.current = true;
    try {
      const data = await api<{ message: Message }>(`/api/channels/${channelId}/messages`, {
        method: "POST",
        body: { text: body, image, location: isPin ? coordsRef.current : undefined },
      });
      setMessages((prev) => merge(prev, [data.message]));
      setText("");
      setImage(null);
      haptic("light");
    } catch (err) {
      notify(errorText(err, "Message not sent."), "error");
      haptic("error");
    } finally {
      setSending(false);
    }
  }

  // ---------- Message actions ----------
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };
  const openMenu = useCallback(
    (m: Message) => {
      if (m.author.id === me.id) return;
      haptic("light");
      setMenuFor(m);
    },
    [me.id],
  );

  async function report(m: Message) {
    setMenuFor(null);
    setHidden((h) => new Set(h).add(m.id));
    try {
      const data = await api<{ hidden: boolean }>(`/api/messages/${m.id}/report`, { method: "POST", body: {} });
      notify(data.hidden ? "Reported. That message is now hidden for everyone." : "Reported. Thanks for keeping PinChat safe.");
    } catch {
      notify("Hidden for you. The report didn't go through, so try again later.", "error");
    }
  }

  async function leave() {
    if (!confirmLeave) {
      setConfirmLeave(true);
      setTimeout(() => setConfirmLeave(false), 4000);
      return;
    }
    try {
      await api(`/api/conversations/${channelId}`, { method: "DELETE" });
      notify(conv?.kind === "direct" ? "Chat ended." : "You left the group.");
      props.onLeft();
    } catch (err) {
      notify(errorText(err), "error");
    }
  }

  // ---------- Render ----------
  const title = isPin ? (pin?.title ?? "Loading…") : conv ? conversationTitle(conv, me.id) : "Loading…";
  const accepted = conv?.members.filter((m) => m.status === "accepted") ?? [];
  const pending = conv?.members.filter((m) => m.status === "pending") ?? [];
  const other: Member | undefined = conv?.kind === "direct" ? conv.members.find((m) => m.id !== me.id) : undefined;
  const menuGroups = menuFor
    ? groups.filter((g) => g.id !== channelId && !g.members.some((m) => m.id === menuFor.author.id))
    : [];

  return (
    <section className="flex h-full min-h-0 flex-col bg-panel" aria-label={`Chat: ${title}`}>
      <header className="flex items-start gap-3 border-b border-line px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted hover:bg-panel-2 hover:text-text"
        >
          ←
        </button>
        {other && <Avatar persona={other} size={36} />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-xl font-extrabold leading-tight tracking-tight">
            {conv?.kind === "group" && <span className="mr-1.5 text-muted">#</span>}
            {title}
          </h2>
          {isPin && pin && (
            <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] text-muted">
              <span className="text-accent">● {active} here now</span>
              <span>{formatDistance(distance)} away</span>
              <span>{formatTimeLeft(pin.expiresAt - now)} left</span>
            </div>
          )}
          {conv && (
            <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] text-muted">
              {conv.kind === "direct" ? (
                other?.status === "pending" ? (
                  <span className="text-accent">Waiting for {other.handle} to accept</span>
                ) : (
                  <span>Private chat</span>
                )
              ) : (
                <>
                  <span>{accepted.length} in group</span>
                  {pending.length > 0 && <span>{pending.length} invited</span>}
                </>
              )}
              <span>{formatTimeLeft(conv.expiresAt - now)} left</span>
            </div>
          )}
        </div>
        {conv && (
          <div className="flex shrink-0 gap-1">
            {conv.kind === "group" && (
              <button
                type="button"
                onClick={() => props.onOpenInvitePicker(conv)}
                className="rounded-xl border border-accent/40 px-3 py-1.5 text-sm font-semibold text-accent hover:bg-accent hover:text-accent-ink"
              >
                Invite
              </button>
            )}
            <button
              type="button"
              onClick={leave}
              className={`rounded-xl px-3 py-1.5 text-sm ${confirmLeave ? "bg-danger text-white" : "text-muted hover:text-danger"}`}
            >
              {confirmLeave ? "Sure?" : conv.kind === "direct" ? "End" : "Leave"}
            </button>
          </div>
        )}
      </header>

      <div ref={listRef} onScroll={onScroll} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-3 py-4">
        {status === "loading" && <p className="py-10 text-center text-sm text-muted">Joining…</p>}
        {status === "error" && <p className="py-10 text-center text-sm text-danger">Couldn&apos;t connect. Retrying…</p>}
        {status === "gone" && (
          <div className="py-16 text-center">
            <div className="font-display text-2xl font-extrabold">{isPin ? "This pin has expired" : "This chat has ended"}</div>
            <p className="mt-2 text-sm text-muted">
              {isPin ? "Everything here self-destructed after 24 hours." : "It expired, or the other person left."}
            </p>
          </div>
        )}
        {status === "ready" && visible.length === 0 && (
          <div className="py-16 text-center">
            <div className="font-display text-xl font-extrabold">{isPin ? "Say hi to the room" : "Say hello"}</div>
            <p className="mt-2 text-sm text-muted">
              {isPin
                ? `Everyone within ${formatDistance(PIN_ZONE_METERS)} can join in.`
                : other?.status === "pending"
                  ? `${other.handle} will see your messages once they accept.`
                  : "Only people in this chat can see it. It disappears in 24 hours."}
            </p>
          </div>
        )}

        {status !== "gone" &&
          visible.map((m, i) => {
            const prev = visible[i - 1];
            const mine = m.author.id === me.id;
            const head = !prev || prev.author.id !== m.author.id || m.createdAt - prev.createdAt > 5 * 60_000;
            return (
              <div key={m.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""} ${head ? "mt-3" : "mt-0.5"}`}>
                <div className="w-8 shrink-0">
                  {head && !mine && (
                    <button type="button" onClick={() => openMenu(m)} aria-label={`Options for ${m.author.handle}`}>
                      <Avatar persona={m.author} />
                    </button>
                  )}
                </div>
                <div className={`flex min-w-0 max-w-[80%] flex-col ${mine ? "items-end" : "items-start"}`}>
                  {head && (
                    <div className={`mb-1 flex items-baseline gap-2 text-xs ${mine ? "flex-row-reverse" : ""}`}>
                      {mine ? (
                        <span className="font-semibold" style={{ color: m.author.color }}>
                          You
                        </span>
                      ) : (
                        <button type="button" onClick={() => openMenu(m)} className="font-semibold hover:underline" style={{ color: m.author.color }}>
                          {m.author.handle}
                        </button>
                      )}
                      <span className="font-mono text-[10px] text-muted">{formatClock(m.createdAt)}</span>
                    </div>
                  )}
                  <div
                    onPointerDown={(e) => {
                      if (e.pointerType === "mouse" && e.button !== 0) return;
                      cancelPress();
                      press.current = setTimeout(() => openMenu(m), 450);
                    }}
                    onPointerUp={cancelPress}
                    onPointerLeave={cancelPress}
                    onPointerCancel={cancelPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      cancelPress();
                      openMenu(m);
                    }}
                    className={`select-none overflow-hidden rounded-2xl text-[15px] leading-snug ${
                      mine ? "rounded-tr-md bg-accent text-accent-ink" : "rounded-tl-md border-l-2 bg-panel-2 text-text"
                    } ${!head ? (mine ? "rounded-tr-2xl" : "rounded-tl-2xl") : ""}`}
                    style={mine ? undefined : { borderLeftColor: m.author.color }}
                  >
                    {m.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={m.image}
                        alt={`Photo from ${m.author.handle}`}
                        className="max-h-72 w-full cursor-zoom-in object-cover"
                        onClick={() => setLightbox(m.image!)}
                        draggable={false}
                      />
                    )}
                    {m.text && <p className="whitespace-pre-wrap break-words px-3 py-2">{m.text}</p>}
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {status !== "gone" && (
        <footer className="border-t border-line p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {!canPost && pin && (
            <p className="mb-2 rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger">
              You&apos;re {formatDistance(distance)} away. Get within {formatDistance(PIN_ZONE_METERS)} to post.
            </p>
          )}
          {(image || processing) && (
            <div className="mb-2 flex items-center gap-3 rounded-xl bg-panel-2 p-2">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="Photo to send" className="h-14 w-14 rounded-lg object-cover" />
              ) : (
                <div className="h-14 w-14 animate-pulse rounded-lg bg-line" />
              )}
              <div className="min-w-0 flex-1 text-xs text-muted">
                {processing ? "Compressing…" : "Location data and EXIF removed. Compressed for low data."}
              </div>
              {image && (
                <button type="button" onClick={() => setImage(null)} className="px-2 text-muted hover:text-text" aria-label="Remove photo">
                  ✕
                </button>
              )}
            </div>
          )}
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={!canPost || processing}
              aria-label="Add a photo"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-panel-2 hover:text-text disabled:opacity-40"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </button>
            <div className="relative min-w-0 flex-1">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder={canPost ? `Message as ${me.handle}` : "Read-only from here"}
                disabled={!canPost}
                aria-label="Message"
                className="field-sizing-content block max-h-36 min-h-11 w-full resize-none rounded-xl border border-line bg-ink px-3 py-2.5 text-[15px] outline-none placeholder:text-muted/70 focus:border-accent disabled:opacity-50"
              />
              {text.length > MAX_MESSAGE_CHARS - 100 && (
                <span className={`absolute bottom-1 right-2 font-mono text-[10px] ${over ? "text-danger" : "text-muted"}`}>
                  {MAX_MESSAGE_CHARS - text.length}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={(!text.trim() && !image) || sending || processing || over || !canPost || cooldown > 0}
              className="h-11 shrink-0 rounded-xl bg-accent px-4 font-bold text-accent-ink transition enabled:hover:brightness-105 disabled:opacity-40"
            >
              {cooldown > 0 ? `${cooldown}s` : "Send"}
            </button>
          </form>
        </footer>
      )}

      {menuFor && (
        <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setMenuFor(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Person actions"
            onClick={(e) => e.stopPropagation()}
            className="animate-rise max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border border-line bg-panel p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:rounded-3xl"
          >
            <div className="flex items-center gap-2 px-2 py-2">
              <Avatar persona={menuFor.author} size={28} />
              <span className="font-semibold">{menuFor.author.handle}</span>
            </div>
            {menuFor.text && <p className="line-clamp-3 px-2 pb-3 text-sm text-muted">&ldquo;{menuFor.text}&rdquo;</p>}

            {conv?.kind !== "direct" && (
              <button
                type="button"
                autoFocus
                onClick={() => {
                  props.onStartDirect(menuFor.author);
                  setMenuFor(null);
                }}
                className="w-full rounded-xl px-3 py-3 text-left font-semibold hover:bg-panel-2"
              >
                Private chat
                <span className="block text-xs font-normal text-muted">Send a chat request. It opens when they accept.</span>
              </button>
            )}
            {menuGroups.length > 0 && (
              <div className="px-3 pb-1 pt-2">
                <div className="text-xs font-medium uppercase tracking-wider text-muted">Invite to group</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {menuGroups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        props.onInviteToGroup(g.id, menuFor.author);
                        setMenuFor(null);
                      }}
                      className="rounded-full border border-line px-3 py-1 text-sm hover:border-accent hover:text-accent"
                    >
                      # {g.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onBlock(menuFor.author);
                setMenuFor(null);
              }}
              className="mt-1 w-full rounded-xl px-3 py-3 text-left font-semibold hover:bg-panel-2"
            >
              Block {menuFor.author.handle}
              <span className="block text-xs font-normal text-muted">Hide everything they post, everywhere, for 24h</span>
            </button>
            <button
              type="button"
              onClick={() => report(menuFor)}
              className="w-full rounded-xl px-3 py-3 text-left font-semibold text-danger hover:bg-danger/10"
            >
              Report message
              <span className="block text-xs font-normal text-muted">Enough reports hide it for everyone</span>
            </button>
            <button type="button" onClick={() => setMenuFor(null)} className="mt-1 w-full rounded-xl py-3 text-muted hover:bg-panel-2">
              Cancel
            </button>
          </div>
        </div>
      )}

      {lightbox && (
        <button
          type="button"
          className="fixed inset-0 z-[1400] grid cursor-zoom-out place-items-center bg-black/90 p-4"
          onClick={() => setLightbox(null)}
          aria-label="Close photo"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-h-full max-w-full rounded-xl" />
        </button>
      )}
    </section>
  );
}
