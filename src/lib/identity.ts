import { SESSION_TTL_MS } from "./constants";
import type { Persona, Session } from "./types";

// 40 adjectives × 40 nouns × 99 numbers = 158,400 handles.
const ADJECTIVES = [
  "Neon", "Cosmic", "Velvet", "Silent", "Lucky", "Rapid", "Misty", "Golden", "Hidden", "Electric",
  "Fuzzy", "Lunar", "Solar", "Crimson", "Amber", "Frosty", "Witty", "Mellow", "Brave", "Clever",
  "Dusky", "Jolly", "Swift", "Gentle", "Wild", "Quiet", "Rustic", "Pixel", "Turbo", "Breezy",
  "Glassy", "Sunny", "Stormy", "Cobalt", "Copper", "Ember", "Jade", "Polar", "Retro", "Zesty",
];

const NOUNS = [
  "Otter", "Fox", "Panda", "Falcon", "Koala", "Lynx", "Heron", "Badger", "Moose", "Gecko",
  "Raven", "Tiger", "Walrus", "Bison", "Puffin", "Marten", "Ibis", "Yak", "Orca", "Newt",
  "Comet", "Cactus", "Maple", "Pebble", "Quasar", "Nimbus", "Harbor", "Meadow", "Rocket", "Lantern",
  "Mango", "Waffle", "Biscuit", "Pretzel", "Acorn", "Fern", "Coral", "Dune", "Glacier", "Thistle",
];

export const PERSONA_COLORS = [
  "#f97316", "#eab308", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6",
  "#8b5cf6", "#d946ef", "#ec4899", "#f43f5e", "#84cc16", "#a78bfa",
];

const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];

export function randomId(prefix = "") {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 14);
}

export function randomPersona(): Persona {
  return {
    id: randomId("s_"),
    handle: `${pick(ADJECTIVES)}${pick(NOUNS)}${1 + Math.floor(Math.random() * 99)}`,
    color: pick(PERSONA_COLORS),
  };
}

const STORAGE_KEY = "pinchat.session";
const BLOCK_KEY = "pinchat.blocked";

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s.id || !s.handle || !s.secret || s.expiresAt <= Date.now()) {
      clearSession();
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function createSession(persona: Persona = randomPersona()): Session {
  const now = Date.now();
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const s: Session = { ...persona, secret, createdAt: now, expiresAt: now + SESSION_TTL_MS };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  localStorage.removeItem(BLOCK_KEY);
  return s;
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(BLOCK_KEY);
}

export function loadBlocked(): string[] {
  try {
    return JSON.parse(localStorage.getItem(BLOCK_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function saveBlocked(ids: string[]) {
  localStorage.setItem(BLOCK_KEY, JSON.stringify(ids));
}

export function toPersona(s: Session): Persona {
  return { id: s.id, handle: s.handle, color: s.color };
}
