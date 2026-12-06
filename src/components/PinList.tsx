"use client";
import { formatAgo, formatTimeLeft } from "@/lib/format";
import { formatDistance } from "@/lib/geo";
import type { PinSummary, RadiusOption } from "@/lib/types";

type Props = {
  pins: PinSummary[];
  loaded: boolean;
  radius: RadiusOption;
  now: number;
  onSelect: (id: string) => void;
  onDrop: () => void;
  onWiden: (() => void) | null;
};

export default function PinList({ pins, loaded, radius, now, onSelect, onDrop, onWiden }: Props) {
  if (!loaded) {
    return (
      <div className="space-y-2 p-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-panel-2" />
        ))}
      </div>
    );
  }

  if (!pins.length) {
    return (
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <div className="font-display text-xl font-extrabold">Quiet within {formatDistance(radius)}</div>
        <p className="mt-2 max-w-xs text-sm text-muted">No pins here yet. Start one, and anyone nearby can join.</p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onDrop}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-accent-ink hover:brightness-105"
          >
            Drop a pin
          </button>
          {onWiden && (
            <button
              type="button"
              onClick={onWiden}
              className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:border-accent hover:text-accent"
            >
              Widen search
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <ul className="space-y-1.5 p-2">
      {pins.map((pin) => {
        const live = pin.activeCount > 0 || pin.recentCount > 0;
        return (
          <li key={pin.id}>
            <button
              type="button"
              onClick={() => onSelect(pin.id)}
              className="group flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-panel-2"
            >
              <span className="relative mt-1.5 flex h-2.5 w-2.5 shrink-0">
                {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />}
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${live ? "bg-accent" : "bg-muted/50"}`} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-text group-hover:text-accent">{pin.title}</span>
                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted">
                  {pin.distance !== undefined && <span>{formatDistance(pin.distance)}</span>}
                  <span>{pin.activeCount > 0 ? `${pin.activeCount} here` : `${pin.messageCount} msgs`}</span>
                  {pin.lastMessageAt && <span>active {formatAgo(pin.lastMessageAt, now)}</span>}
                  <span>{formatTimeLeft(pin.expiresAt - now)} left</span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
