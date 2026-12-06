"use client";
import { useCallback, useEffect, useState } from "react";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useInbox } from "@/hooks/useInbox";
import { useNow } from "@/hooks/useNow";
import { usePins } from "@/hooks/usePins";
import { api, ApiError, errorText, registerSession } from "@/lib/api";
import { RADIUS_OPTIONS } from "@/lib/constants";
import { formatTimeLeft } from "@/lib/format";
import { distanceMeters, formatDistance } from "@/lib/geo";
import { clearSession, createSession, loadBlocked, loadSession, saveBlocked, toPersona } from "@/lib/identity";
import { haptic, initTelegram, tg } from "@/lib/telegram";
import type { Conversation, Persona, PinSummary, RadiusOption, Session } from "@/lib/types";
import Avatar from "./Avatar";
import ChatRoom from "./ChatRoom";
import DropPinDialog from "./DropPinDialog";
import InboxPanel from "./InboxPanel";
import InvitePicker from "./InvitePicker";
import AppMap from "./AppMap";
import Onboarding from "./Onboarding";
import PinList from "./PinList";

type Toast = { id: number; text: string; tone: "info" | "error" };
type View = { kind: "pins" } | { kind: "pin"; id: string } | { kind: "inbox" } | { kind: "conv"; id: string };

function initialSession(): { session: Session | null; expired: boolean } {
  const hadOne = !!localStorage.getItem("pinchat.session");
  const session = loadSession();
  return { session, expired: hadOne && !session };
}

export default function PinChatApp() {
  const [boot] = useState(initialSession);
  const [session, setSession] = useState<Session | null>(boot.session);
  const [forceDemo, setForceDemo] = useState(false);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const now = useNow(15_000);

  const live = session && session.expiresAt > now ? session : null;
  const expired = boot.expired || (!!session && !live);

  const geo = useGeolocation(!!live, forceDemo);
  const [radius, setRadius] = useState<RadiusOption>(500);
  // An area the user chose to explore instead of their own position (null = follow the user).
  const [area, setArea] = useState<{ lat: number; lng: number } | null>(null);
  // Where the user dragged the map to; offers "Show pins in this area".
  const [panned, setPanned] = useState<{ lat: number; lng: number } | null>(null);
  const viewCenter = area ?? geo.coords;
  const { pins, loaded, upsert } = usePins(live ? viewCenter : null, radius);
  const { inbox, loaded: inboxLoaded, refresh: refreshInbox } = useInbox(!!live);

  const [view, setView] = useState<View>({ kind: "pins" });
  const [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const [dropOpen, setDropOpen] = useState(false);
  const [sheetUp, setSheetUp] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [blocked, setBlocked] = useState<string[]>(loadBlocked);
  const [selectedSnapshot, setSelectedSnapshot] = useState<PinSummary | undefined>(undefined);
  const [people, setPeople] = useState<Map<string, Persona>>(() => new Map());
  const [pickerFor, setPickerFor] = useState<Conversation | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const notify = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  // ---------- Telegram Mini App ----------
  useEffect(() => initTelegram(), []);
  useEffect(() => {
    const app = tg();
    if (!app) return;
    if (view.kind === "pins") {
      app.BackButton.hide();
      return;
    }
    const back = () => setView(view.kind === "conv" ? { kind: "inbox" } : { kind: "pins" });
    app.BackButton.show();
    app.BackButton.onClick(back);
    return () => app.BackButton.offClick(back);
  }, [view]);

  // ---------- Server session ----------
  const liveId = live?.id;
  useEffect(() => {
    const s = loadSession();
    if (!liveId || !s) return;
    registerSession(s).catch((err) => {
      if (err.status === 403) setBlockedReason(err.message);
      else if (err.status === 409 || err.status === 401) {
        clearSession();
        setSession(null);
      } else if (err.status === 429) setBlockedReason(err.message);
    });
  }, [liveId]);

  const enter = useCallback(
    async (persona: Persona, demo: boolean) => {
      const s = createSession(persona);
      try {
        await registerSession(s);
        setForceDemo(demo);
        setSession(s);
      } catch (err) {
        clearSession();
        // Telegram-only or daily-cap refusals won't go away on retry: show a full screen, not a toast.
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 403 || status === 429) setBlockedReason(errorText(err));
        else notify(errorText(err), "error");
      }
    },
    [notify],
  );

  // ---------- Actions ----------
  const selectPin = useCallback(
    (id: string) => {
      const pin = pins.find((p) => p.id === id);
      setSelectedSnapshot(pin);
      setView({ kind: "pin", id });
      if (pin) setFocus({ lat: pin.lat, lng: pin.lng });
    },
    [pins],
  );

  const block = useCallback(
    (p: Persona) => {
      setBlocked((list) => {
        const next = list.includes(p.id) ? list : [...list, p.id];
        saveBlocked(next);
        return next;
      });
      notify(`Blocked ${p.handle}. You won't see their messages or invites.`);
    },
    [notify],
  );

  const seen = useCallback((list: Persona[]) => {
    setPeople((prev) => {
      if (list.every((p) => prev.has(p.id))) return prev;
      const next = new Map(prev);
      for (const p of list) next.set(p.id, p);
      return next;
    });
  }, []);

  const startDirect = useCallback(
    async (p: Persona) => {
      try {
        const { conversation } = await api<{ conversation: Conversation }>("/api/conversations", {
          method: "POST",
          body: { kind: "direct", with: p.id },
        });
        const pending = conversation.members.find((m) => m.id === p.id)?.status === "pending";
        notify(pending ? `Chat request sent to ${p.handle}.` : `Chat with ${p.handle} opened.`);
        haptic("success");
        refreshInbox();
        setView({ kind: "conv", id: conversation.id });
      } catch (err) {
        notify(errorText(err), "error");
      }
    },
    [notify, refreshInbox],
  );

  const inviteToGroup = useCallback(
    async (groupId: string, p: Persona) => {
      try {
        await api(`/api/conversations/${groupId}/members`, { method: "POST", body: { sessionId: p.id } });
        notify(`Invited ${p.handle}. They'll join when they accept.`);
        refreshInbox();
        return true;
      } catch (err) {
        notify(errorText(err), "error");
        return false;
      }
    },
    [notify, refreshInbox],
  );

  const respond = useCallback(
    async (id: string, accept: boolean) => {
      try {
        await api(`/api/conversations/${id}/respond`, { method: "POST", body: { accept } });
        refreshInbox();
        if (accept) {
          haptic("success");
          setView({ kind: "conv", id });
        }
      } catch (err) {
        notify(errorText(err), "error");
        refreshInbox();
      }
    },
    [notify, refreshInbox],
  );

  const createGroup = useCallback(
    async (title: string) => {
      try {
        const { conversation } = await api<{ conversation: Conversation }>("/api/conversations", {
          method: "POST",
          body: { kind: "group", title },
        });
        refreshInbox();
        setView({ kind: "conv", id: conversation.id });
        setPickerFor(conversation);
      } catch (err) {
        notify(errorText(err), "error");
        throw err;
      }
    },
    [notify, refreshInbox],
  );

  async function dropIdentity() {
    if (!confirmDrop) {
      setConfirmDrop(true);
      setTimeout(() => setConfirmDrop(false), 5000);
      return;
    }
    try {
      const r = await api<{ removedMessages: number }>("/api/session", { method: "DELETE" });
      notify(`Identity dropped. ${r.removedMessages} message${r.removedMessages === 1 ? "" : "s"} deleted.`);
    } catch (err) {
      // Still forget it locally; the server deletes it at its 24h expiry anyway.
      notify(`Forgot your persona on this device, but the server didn't confirm: ${errorText(err)}`, "error");
    }
    clearSession();
    setSession(null);
    setView({ kind: "pins" });
    setBlocked([]);
    setPeople(new Map());
    setMenuOpen(false);
    setConfirmDrop(false);
  }

  // ---------- Screens ----------
  if (blockedReason) {
    return (
      <div className="grid h-full place-items-center bg-ink px-6 text-center">
        <div className="max-w-sm">
          <p className="font-display text-2xl font-extrabold">Can&apos;t open PinChat here</p>
          <p className="mt-2 text-sm text-muted">{blockedReason}</p>
        </div>
      </div>
    );
  }

  if (!live) return <Onboarding expired={expired} onEnter={enter} />;

  if (!geo.coords) {
    return (
      <div className="grid h-full place-items-center bg-ink px-6 text-center">
        <div>
          <div className="relative mx-auto h-16 w-16">
            <span className="absolute inset-0 animate-ping rounded-full bg-accent/40" />
            <span className="absolute inset-4 rounded-full bg-accent" />
          </div>
          <p className="mt-6 font-display text-2xl font-extrabold">Finding where you are…</p>
          <p className="mt-2 text-sm text-muted">Allow location access so we can show the pins around you.</p>
          <button type="button" onClick={() => setForceDemo(true)} className="mt-6 text-sm text-muted underline underline-offset-4 hover:text-text">
            Use a demo location instead
          </button>
        </div>
      </div>
    );
  }

  const me = toPersona(live);
  const selectedPinId = view.kind === "pin" ? view.id : null;
  const selectedPin = pins.find((p) => p.id === selectedPinId) ?? selectedSnapshot;
  const nextRadius = RADIUS_OPTIONS.find((r) => r.value > radius)?.value ?? null;
  const groups = inbox.conversations.filter((c) => c.kind === "group");
  const inviteCount = inbox.invites.filter((i) => !i.from || !blocked.includes(i.from.id)).length;
  const fullScreenOnMobile = view.kind !== "pins";
  const center = viewCenter ?? geo.coords;
  // Refit when the user asks, and once more when the real GPS fix replaces a cached/demo position.
  const fitKey = `${recenterKey}:${!area && geo.status === "live"}`;
  const showSearchHere = !!panned && distanceMeters(panned, center) > radius * 0.35;

  const exploreHere = () => {
    if (!panned) return;
    setArea(panned);
    setPanned(null);
    setFocus(null);
    setView({ kind: "pins" });
    setRecenterKey((k) => k + 1);
  };
  const backToMe = () => {
    setArea(null);
    setPanned(null);
    setFocus(null);
    setRecenterKey((k) => k + 1);
  };

  const chatProps = {
    me,
    coords: geo.coords,
    blocked,
    now,
    groups,
    onBlock: block,
    notify,
    onStartDirect: startDirect,
    onInviteToGroup: (id: string, p: Persona) => void inviteToGroup(id, p),
    onSeen: seen,
    onOpenInvitePicker: setPickerFor,
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-ink">
      {/* Map */}
      <div className="absolute inset-0 z-0">
        <AppMap
          center={center}
          me={geo.coords}
          radius={radius}
          pins={pins}
          selectedId={selectedPinId}
          onSelect={selectPin}
          recenterKey={fitKey}
          focus={focus}
          onPan={setPanned}
        />
      </div>

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex flex-wrap items-start gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:pl-[404px]">
        <div className="pointer-events-auto flex h-11 items-center rounded-2xl border border-line bg-panel/90 px-4 font-display text-lg font-extrabold tracking-tight backdrop-blur md:absolute md:left-3 md:top-3">
          Pin<span className="text-accent">Chat</span>
        </div>

        <div
          role="radiogroup"
          aria-label="Search radius"
          className="pointer-events-auto order-3 flex h-11 w-full rounded-2xl border border-line bg-panel/90 p-1 backdrop-blur sm:order-none sm:w-auto"
        >
          {RADIUS_OPTIONS.map((r) => (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={radius === r.value}
              onClick={() => {
                setRadius(r.value);
                setPanned(null);
                setRecenterKey((k) => k + 1);
              }}
              title={r.hint}
              className={`flex-1 rounded-xl px-4 text-sm font-semibold transition sm:flex-none ${
                radius === r.value ? "bg-accent text-accent-ink" : "text-muted hover:text-text"
              }`}
            >
              {r.label}
              <span className="ml-1.5 hidden text-[11px] font-normal opacity-70 lg:inline">{r.hint}</span>
            </button>
          ))}
        </div>

        <div className="relative ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => setView(view.kind === "inbox" ? { kind: "pins" } : { kind: "inbox" })}
            aria-label={`Chats${inviteCount ? `, ${inviteCount} new invites` : ""}`}
            className={`pointer-events-auto relative grid h-11 w-11 place-items-center rounded-2xl border bg-panel/90 backdrop-blur hover:border-accent/50 ${
              view.kind === "inbox" || view.kind === "conv" ? "border-accent text-accent" : "border-line"
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M4 5h16v11H9l-5 4z" strokeLinejoin="round" />
            </svg>
            {inviteCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 font-mono text-[11px] font-bold text-accent-ink">
                {inviteCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            className="pointer-events-auto flex h-11 items-center gap-2 rounded-2xl border border-line bg-panel/90 pl-1.5 pr-3 backdrop-blur hover:border-accent/50"
          >
            <Avatar persona={me} size={32} />
            <span className="text-left leading-tight">
              <span className="block max-w-[9rem] truncate text-sm font-semibold">{me.handle}</span>
              <span className="block font-mono text-[10px] text-muted">{formatTimeLeft(live.expiresAt - now)} left</span>
            </span>
          </button>
          {menuOpen && (
            <div className="pointer-events-auto absolute right-0 top-full mt-2 w-72 rounded-2xl border border-line bg-panel p-2 shadow-2xl animate-rise">
              <p className="px-3 py-2 text-xs leading-relaxed text-muted">
                You&apos;re <span className="font-semibold text-text">{me.handle}</span> until{" "}
                {new Date(live.expiresAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}. Then this
                persona, and everything it posted, is gone.
              </p>
              {blocked.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBlocked([]);
                    saveBlocked([]);
                    setMenuOpen(false);
                    notify("Unblocked everyone.");
                  }}
                  className="w-full rounded-xl px-3 py-2.5 text-left text-sm hover:bg-panel-2"
                >
                  Unblock {blocked.length} {blocked.length === 1 ? "person" : "people"}
                </button>
              )}
              <button
                type="button"
                onClick={dropIdentity}
                className={`w-full rounded-xl px-3 py-2.5 text-left text-sm ${confirmDrop ? "bg-danger text-white" : "text-danger hover:bg-danger/10"}`}
              >
                {confirmDrop ? "Tap again: delete all my messages" : "Drop this identity now"}
                <span className={`block text-xs ${confirmDrop ? "text-white/80" : "text-muted"}`}>
                  Deletes every message and photo you posted and leaves your chats. Pins you made stay until they expire.
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Status chips under the top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-[108px] z-[999] flex flex-col items-center gap-2 px-3 sm:top-[68px] md:pl-[404px]">
        {showSearchHere ? (
          <button
            type="button"
            onClick={exploreHere}
            className="pointer-events-auto rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink shadow-lg shadow-black/40 hover:brightness-105"
          >
            Show pins in this area
          </button>
        ) : area ? (
          <button
            type="button"
            onClick={backToMe}
            className="pointer-events-auto rounded-full border border-accent/40 bg-panel/90 px-3 py-1.5 text-xs text-text backdrop-blur hover:border-accent"
          >
            Exploring another area · <span className="font-semibold text-accent">Back to my location</span>
          </button>
        ) : (
          (geo.status === "fallback" || (geo.status === "cached" && geo.reason)) && (
            <p className="rounded-full border border-line bg-panel/90 px-3 py-1.5 text-xs text-muted backdrop-blur">
              {geo.reason}. {geo.status === "cached" ? "Showing your last known area." : "Showing a demo area."}
            </p>
          )
        )}
      </div>

      {/* Map controls */}
      <div className={`absolute right-3 z-[1000] flex flex-col gap-2 ${fullScreenOnMobile ? "max-md:hidden" : ""} bottom-[calc(38dvh+0.75rem)] md:bottom-6`}>
        <button
          type="button"
          onClick={backToMe}
          aria-label="Recenter on me"
          title="My location"
          className="grid h-12 w-12 place-items-center rounded-2xl border border-line bg-panel/90 text-xl backdrop-blur hover:border-accent hover:text-accent"
        >
          ◎
        </button>
        <button
          type="button"
          onClick={() => setDropOpen(true)}
          aria-label="Drop a pin"
          className="grid h-12 w-12 place-items-center rounded-2xl bg-accent text-2xl font-bold text-accent-ink shadow-lg shadow-black/40 hover:brightness-105"
        >
          +
        </button>
      </div>

      {/* Side panel (desktop) / bottom sheet (mobile) */}
      <aside
        className={`absolute z-[1050] flex flex-col overflow-hidden border-line bg-panel transition-[height] duration-300
          max-md:inset-x-0 max-md:bottom-0 max-md:rounded-t-3xl max-md:border-t
          md:bottom-3 md:left-3 md:top-[68px] md:w-[380px] md:rounded-3xl md:border md:bg-panel/95 md:backdrop-blur
          ${fullScreenOnMobile ? "max-md:h-[100dvh] max-md:rounded-none max-md:border-0" : sheetUp ? "max-md:h-[80dvh]" : "max-md:h-[38dvh]"}`}
      >
        {view.kind === "pin" && (
          <ChatRoom
            key={view.id}
            channelId={view.id}
            initialPin={selectedPin}
            onClose={() => setView({ kind: "pins" })}
            onLeft={() => setView({ kind: "pins" })}
            {...chatProps}
          />
        )}
        {view.kind === "conv" && (
          <ChatRoom
            key={view.id}
            channelId={view.id}
            onClose={() => setView({ kind: "inbox" })}
            onLeft={() => {
              refreshInbox();
              setView({ kind: "inbox" });
            }}
            {...chatProps}
          />
        )}
        {view.kind === "inbox" && (
          <InboxPanel
            inbox={inbox}
            loaded={inboxLoaded}
            me={me}
            now={now}
            blocked={blocked}
            onBack={() => setView({ kind: "pins" })}
            onOpen={(id) => setView({ kind: "conv", id })}
            onRespond={respond}
            onCreateGroup={createGroup}
          />
        )}
        {view.kind === "pins" && (
          <>
            <button
              type="button"
              onClick={() => setSheetUp((u) => !u)}
              className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-line md:hidden"
              aria-label={sheetUp ? "Collapse list" : "Expand list"}
            />
            <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
              <div>
                <h2 className="font-display text-xl font-extrabold tracking-tight">Nearby pins</h2>
                <p className="font-mono text-[11px] text-muted">
                  {loaded ? `${pins.length} within ${formatDistance(radius)}` : "Scanning…"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDropOpen(true)}
                className="rounded-xl border border-accent/40 px-3 py-2 text-sm font-semibold text-accent hover:bg-accent hover:text-accent-ink"
              >
                + Drop pin
              </button>
            </div>
            {inviteCount > 0 && (
              <button
                type="button"
                onClick={() => setView({ kind: "inbox" })}
                className="mx-3 mb-1 flex items-center justify-between rounded-2xl border border-accent/30 bg-accent/10 px-3 py-2.5 text-left text-sm"
              >
                <span>
                  <span className="font-semibold text-accent">
                    {inviteCount} chat invite{inviteCount === 1 ? "" : "s"}
                  </span>{" "}
                  waiting for you
                </span>
                <span className="text-accent">→</span>
              </button>
            )}
            <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
              <PinList
                pins={pins}
                loaded={loaded}
                radius={radius}
                now={now}
                onSelect={selectPin}
                onDrop={() => setDropOpen(true)}
                onWiden={
                  nextRadius
                    ? () => {
                        setRadius(nextRadius);
                        setPanned(null);
                        setRecenterKey((k) => k + 1);
                      }
                    : null
                }
              />
            </div>
          </>
        )}
      </aside>

      {dropOpen && (
        <DropPinDialog
          location={geo.coords}
          onClose={() => setDropOpen(false)}
          onCreated={(pin) => {
            setDropOpen(false);
            // New pins are always at the user's position, so come back to it.
            setArea(null);
            setPanned(null);
            upsert(pin);
            setSelectedSnapshot(pin);
            setView({ kind: "pin", id: pin.id });
            setFocus({ lat: pin.lat, lng: pin.lng });
            notify("Pin dropped. It'll vanish in 24 hours.");
          }}
        />
      )}

      {pickerFor && (
        <InvitePicker
          group={pickerFor}
          people={[...people.values()]}
          blocked={blocked}
          onInvite={(p) => inviteToGroup(pickerFor.id, p)}
          onClose={() => setPickerFor(null)}
        />
      )}

      {/* Toasts */}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[1500] flex flex-col items-center gap-2 px-4 md:bottom-auto md:top-20">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`animate-rise max-w-sm rounded-2xl border px-4 py-2.5 text-sm shadow-xl ${
              t.tone === "error" ? "border-danger/40 bg-[#2a1216] text-[#ffc7cd]" : "border-line bg-panel text-text"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
