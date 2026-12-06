"use client";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { PIN_TITLE_MAX, PIN_TITLE_MIN } from "@/lib/constants";
import type { PinSummary } from "@/lib/types";

type Props = {
  location: { lat: number; lng: number };
  onClose: () => void;
  onCreated: (pin: PinSummary) => void;
};

const IDEAS = ["Gate B12 delay lounge", "Study group: library 2F", "Afterparty lobby", "Best espresso open now?", "Lost & found"];

export default function DropPinDialog({ location, onClose, onCreated }: Props) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const trimmed = title.trim();
  const valid = trimmed.length >= PIN_TITLE_MIN && trimmed.length <= PIN_TITLE_MAX;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ pin: PinSummary }>("/api/pins", { method: "POST", body: { title: trimmed, location } });
      onCreated(data.pin);
    } catch (err) {
      setError(errorText(err, "Couldn't drop that pin."));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="animate-rise w-full max-w-md rounded-t-3xl border border-line bg-panel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drop-title"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="drop-title" className="font-display text-2xl font-extrabold tracking-tight">
              Drop a pin here
            </h2>
            <p className="mt-1 text-sm text-muted">
              It goes on the map at your current spot (rounded to about 10m) and vanishes in 24 hours.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-muted hover:text-text">
            ✕
          </button>
        </div>

        <label className="mt-5 block">
          <span className="sr-only">Pin title</span>
          <input
            ref={input}
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, PIN_TITLE_MAX))}
            placeholder="What's happening here?"
            className="w-full rounded-2xl border border-line bg-ink px-4 py-3 text-base outline-none placeholder:text-muted/70 focus:border-accent"
          />
        </label>
        <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
          <span>{error ? <span className="text-danger">{error}</span> : "Be specific: people will find it by the title."}</span>
          <span>
            {title.length}/{PIN_TITLE_MAX}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => setTitle(idea)}
              className="rounded-full border border-line px-3 py-1 text-xs text-muted hover:border-accent hover:text-accent"
            >
              {idea}
            </button>
          ))}
        </div>

        <button
          type="submit"
          disabled={!valid || busy}
          className="mt-5 w-full rounded-2xl bg-accent py-3.5 font-display text-lg font-extrabold text-accent-ink transition enabled:hover:brightness-105 disabled:opacity-40"
        >
          {busy ? "Dropping…" : "Drop pin"}
        </button>
      </form>
    </div>
  );
}
