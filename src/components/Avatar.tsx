import { initials } from "@/lib/format";
import type { Persona } from "@/lib/types";

export default function Avatar({ persona, size = 32 }: { persona: Persona; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full font-mono font-bold text-[#0b0d10]"
      style={{ width: size, height: size, background: persona.color, fontSize: Math.round(size * 0.36) }}
    >
      {initials(persona.handle)}
    </span>
  );
}
