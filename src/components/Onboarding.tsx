"use client";
import { useState } from "react";
import { randomPersona } from "@/lib/identity";
import type { Persona } from "@/lib/types";
import Avatar from "./Avatar";

type Props = {
  expired: boolean;
  onEnter: (persona: Persona, demo: boolean) => void;
};

const PROMISES = [
  { title: "No sign-up", body: "No phone, no email, no profile. Just a handle that's yours for a day." },
  { title: "Gone in 24 hours", body: "Your identity, messages and photos all self-destruct." },
  { title: "Location stays private", body: "Used only to place pins and check you're nearby. Never shown to anyone." },
];

export default function Onboarding({ expired, onEnter }: Props) {
  const [persona, setPersona] = useState<Persona>(() => randomPersona());
  const [spin, setSpin] = useState(0);

  return (
    <main className="relative flex h-full flex-col overflow-y-auto bg-ink">
      {/* Decorative concentric rings echo the 100m / 500m / 2km radii. */}
      <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 h-[640px] w-[640px] opacity-60">
        {[1, 0.66, 0.33].map((s) => (
          <div
            key={s}
            className="absolute inset-0 m-auto rounded-full border border-dashed border-accent/25"
            style={{ width: `${s * 100}%`, height: `${s * 100}%` }}
          />
        ))}
        <div className="absolute inset-0 m-auto h-4 w-4 rounded-full bg-accent shadow-[0_0_40px_10px_rgba(215,255,60,0.35)]" />
      </div>

      <div className="relative mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-12">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-accent">Hyper-local · Ephemeral · Anonymous</p>
        <h1 className="mt-4 font-display text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-6xl">
          Talk to who&apos;s here.
          <br />
          <span className="text-muted">Right now.</span>
        </h1>
        <p className="mt-5 max-w-md text-base leading-relaxed text-muted">
          PinChat drops chat rooms onto real places. Open it in a stadium, a terminal, a campus or a café and start
          talking to the people around you.
        </p>

        {expired && (
          <p className="mt-6 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-text">
            Your last persona expired after 24 hours, as promised. Here&apos;s a fresh one.
          </p>
        )}

        <div className="mt-8 rounded-2xl border border-line bg-panel p-4">
          <p className="text-xs font-medium uppercase tracking-wider text-muted">Your persona for the next 24h</p>
          <div className="mt-3 flex items-center gap-3">
            <div key={spin} className="animate-rise">
              <Avatar persona={persona} size={48} />
            </div>
            <div key={`h${spin}`} className="animate-rise min-w-0 flex-1">
              <div className="truncate font-display text-2xl font-extrabold tracking-tight">{persona.handle}</div>
              <div className="text-xs text-muted">1 of 158,400 possible handles</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPersona(randomPersona());
                setSpin((n) => n + 1);
              }}
              className="rounded-xl border border-line px-3 py-2 text-sm font-medium text-text transition hover:border-accent hover:text-accent"
            >
              Shuffle
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onEnter(persona, false)}
          className="mt-5 w-full rounded-2xl bg-accent px-6 py-4 font-display text-lg font-extrabold text-accent-ink transition hover:brightness-105 active:scale-[0.99]"
        >
          Share location &amp; enter
        </button>
        <button
          type="button"
          onClick={() => onEnter(persona, true)}
          className="mt-3 w-full rounded-2xl px-6 py-2 text-sm text-muted underline-offset-4 hover:text-text hover:underline"
        >
          Explore with a demo location instead
        </button>

        <ul className="mt-10 grid gap-4 sm:grid-cols-3">
          {PROMISES.map((p) => (
            <li key={p.title} className="border-t border-line pt-3">
              <div className="text-sm font-semibold text-text">{p.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-muted">{p.body}</div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
