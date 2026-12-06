"use client";
import { useEffect, useState } from "react";
import type { Conversation, Persona } from "@/lib/types";
import Avatar from "./Avatar";

type Props = {
  group: Conversation;
  people: Persona[];
  blocked: string[];
  onInvite: (p: Persona) => Promise<boolean>;
  onClose: () => void;
};

/** Pick people you've seen in pins to invite to a group. */
export default function InvitePicker({ group, people, blocked, onInvite, onClose }: Props) {
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const candidates = people.filter((p) => !blocked.includes(p.id) && !group.members.some((m) => m.id === p.id));

  return (
    <div className="fixed inset-0 z-[1250] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-rise flex max-h-[80dvh] w-full max-w-md flex-col rounded-t-3xl border border-line bg-panel p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="invite-title" className="font-display text-2xl font-extrabold tracking-tight">
              Invite to #{group.title}
            </h2>
            <p className="mt-1 text-sm text-muted">People you&apos;ve seen in pins today. They join when they accept.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-muted hover:text-text">
            ✕
          </button>
        </div>
        <ul className="scrollbar-thin mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto">
          {candidates.length === 0 && (
            <li className="py-8 text-center text-sm text-muted">
              Nobody to invite yet. Open a few pins: anyone who&apos;s posted there shows up here.
            </li>
          )}
          {candidates.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-panel-2">
              <Avatar persona={p} />
              <span className="min-w-0 flex-1 truncate font-semibold">{p.handle}</span>
              <button
                type="button"
                disabled={sent.has(p.id) || busy === p.id}
                onClick={async () => {
                  setBusy(p.id);
                  if (await onInvite(p)) setSent((s) => new Set(s).add(p.id));
                  setBusy(null);
                }}
                className="rounded-xl bg-accent px-3 py-1.5 text-sm font-bold text-accent-ink disabled:bg-panel-2 disabled:text-muted"
              >
                {sent.has(p.id) ? "Invited" : "Invite"}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
