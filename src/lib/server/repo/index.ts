import { MemoryRepo } from "./memory";
import { SupabaseRepo } from "./supabase";
import type { Repo } from "./types";

const g = globalThis as unknown as { __pinchatRepo?: Repo };

/** Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set; in-memory otherwise. */
export function repo(): Repo {
  if (!g.__pinchatRepo) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    g.__pinchatRepo = url && key ? new SupabaseRepo(url, key) : new MemoryRepo();
    console.log(`[pinchat] storage: ${g.__pinchatRepo.kind}`);
  }
  return g.__pinchatRepo;
}

export type { Repo, SessionRecord } from "./types";
