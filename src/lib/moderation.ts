/**
 * Prototype moderation pipeline: blocklist match plus a heuristic toxicity score.
 * In production this is a serverless call to a real classifier; the interface
 * (text in, verdict out, in milliseconds) stays the same.
 */

export type Verdict = { ok: true; score: number } | { ok: false; score: number; reason: string };

// Phrases that are always blocked. Extend from a managed list in production.
const BLOCKLIST = [
  "kill yourself",
  "kys",
  "go die",
  "i will kill you",
  "i'll kill you",
  "i will find you",
  "send nudes",
];

const INSULTS = [
  "idiot", "stupid", "moron", "loser", "dumb", "trash", "pathetic", "worthless",
  "shut up", "hate you", "ugly", "disgusting", "freak", "clown",
];

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c)
    .replace(/(.)\1{2,}/g, "$1$1") // "stuuuupid" → "stuupid"
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsPhrase(haystack: string, phrase: string) {
  return new RegExp(`(^| )${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(haystack);
}

export function moderate(text: string): Verdict {
  const norm = normalize(text);
  const squashed = norm.replace(/(\w)\1+/g, "$1");

  for (const phrase of BLOCKLIST) {
    if (containsPhrase(norm, phrase) || containsPhrase(squashed, phrase)) {
      return { ok: false, score: 1, reason: "This message breaks PinChat's safety rules." };
    }
  }

  let score = 0;
  for (const w of INSULTS) {
    if (containsPhrase(norm, w) || containsPhrase(squashed, w)) score += 0.3;
  }
  // Directed at someone ("you are an idiot") is worse than about something.
  if (score > 0 && /\b(you|ur|u)\b/.test(norm)) score += 0.2;

  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 12 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.75) score += 0.2;
  if (/[!?]{4,}/.test(text)) score += 0.1;

  const urls = text.match(/https?:\/\/\S+/gi) ?? [];
  if (urls.length > 2) return { ok: false, score: 1, reason: "Too many links: looks like spam." };

  score = Math.min(1, score);
  if (score >= 0.7) return { ok: false, score, reason: "Message blocked by the toxicity filter. Keep it friendly." };
  return { ok: true, score };
}
