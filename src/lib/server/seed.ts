import { PIN_TTL_MS } from "../constants";
import { coarsen, offset } from "../geo";
import { randomId, randomPersona } from "../identity";
import type { Message, Persona, Pin } from "../types";

type Script = { title: string; minM: number; maxM: number; ageMin: number; lines: string[]; ambient: string[] };

const SCRIPTS: Script[] = [
  {
    title: "Coffee line check ☕",
    minM: 20,
    maxM: 90,
    ageMin: 50,
    lines: [
      "How long is the line at the corner café right now?",
      "Just walked past: maybe 6 people, moving fast",
      "Oat milk is out again fyi",
      "noooo",
      "The new barista makes a great flat white though",
    ],
    ambient: ["Line's down to 2 people now", "Anyone know if they have wifi?", "Grabbed the last croissant, sorry 🥐"],
  },
  {
    title: "Is the Wi-Fi down for anyone else?",
    minM: 30,
    maxM: 95,
    ageMin: 25,
    lines: [
      "Wi-Fi in this building just died for me",
      "Same here, my laptop dropped 5 minutes ago",
      "Phone hotspot it is",
      "It's back on the 2nd floor if you're nearby",
    ],
    ambient: ["Still flaky on the ground floor", "Working again for me", "Restarting my router out of solidarity"],
  },
  {
    title: "Lost dog: brown terrier, red collar",
    minM: 150,
    maxM: 480,
    ageMin: 140,
    lines: [
      "My terrier Biscuit slipped his leash near the park entrance. Brown, red collar, very friendly",
      "Will keep an eye out!",
      "Saw a small brown dog heading toward the bakery about 10 min ago",
      "Thank you!! heading there now",
      "Sharing with the dog walkers group",
    ],
    ambient: ["Any update on Biscuit?", "Checked behind the bakery, no sign yet", "Fingers crossed 🐾"],
  },
  {
    title: "Pickup soccer tonight?",
    minM: 120,
    maxM: 450,
    ageMin: 90,
    lines: [
      "Anyone up for pickup soccer at the field around 6?",
      "I'm in, bringing a ball",
      "Count me in, I have cones",
      "We need 2 more for 5v5",
    ],
    ambient: ["Still need one more!", "Is it still on if it drizzles?", "Leaving now, see you there"],
  },
  {
    title: "Traffic on the main road?",
    minM: 700,
    maxM: 1900,
    ageMin: 35,
    lines: [
      "Is the main road still backed up?",
      "Yes, looks like a stalled truck near the intersection",
      "Take the side streets, way quicker",
      "Buses are running about 15 min late",
    ],
    ambient: ["Clearing up a bit now", "Tow truck just arrived", "Still slow heading north"],
  },
  {
    title: "Weekend market finds",
    minM: 600,
    maxM: 1800,
    ageMin: 200,
    lines: [
      "The honey stall is back this week 🍯",
      "Anyone know where the vintage record guy set up?",
      "Back corner near the fountain",
      "Get the peach hand pies before they sell out",
    ],
    ambient: ["Hand pies are gone 😭", "Live music starting by the fountain", "Flower stall is doing 2-for-1"],
  },
  {
    title: "Late-night food recs?",
    minM: 800,
    maxM: 1950,
    ageMin: 15,
    lines: [
      "What's still open for food after 11 around here?",
      "The noodle place on the corner goes till 2",
      "Second the noodle place. Get the spicy wontons",
    ],
    ambient: ["Taco truck is out tonight too", "Noodle place has a short wait right now", "Thanks all, wontons secured"],
  },
];

let pool: Persona[] | null = null;
const personas = () => (pool ??= Array.from({ length: 16 }, () => randomPersona()));

export function seedAround(origin: { lat: number; lng: number }, now: number) {
  const personaPool = personas();
  return SCRIPTS.map((script, i) => {
    const pos = offset(origin, (i * 137.5 + Math.random() * 40) % 360, script.minM + Math.random() * (script.maxM - script.minM));
    const createdAt = now - script.ageMin * 60_000;
    const cast = shuffle(personaPool).slice(0, 4);
    const pin: Pin = {
      id: randomId("p_"),
      title: script.title,
      lat: coarsen(pos.lat),
      lng: coarsen(pos.lng),
      createdAt,
      expiresAt: createdAt + PIN_TTL_MS,
      creator: cast[0],
      seeded: true,
    };
    const step = (script.ageMin * 60_000) / (script.lines.length + 1);
    const messages: Message[] = script.lines.map((text, j) => {
      const at = createdAt + step * (j + 1);
      return {
        id: randomId("m_"),
        channelId: pin.id,
        author: cast[j % cast.length],
        text,
        createdAt: at,
        expiresAt: pin.expiresAt,
      };
    });
    return { pin, messages };
  });
}

export function ambientLine(pin: Pin): { author: Persona; text: string } {
  const script = SCRIPTS.find((s) => s.title === pin.title);
  const lines = script?.ambient ?? ["👋", "Anyone else around?"];
  const personaPool = personas();
  return { author: personaPool[Math.floor(Math.random() * personaPool.length)], text: lines[Math.floor(Math.random() * lines.length)] };
}

function shuffle<T>(arr: T[]) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
