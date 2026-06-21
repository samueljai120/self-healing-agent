import { createSupabaseContext } from "@supabase/server";
import { supabaseConfigured, type Database } from "./supabase";

/**
 * The "self-learning" store. When the agent fixes a bug it distills a one-line
 * lesson; future runs of the same CATEGORY retrieve those lessons into the
 * agent's context, so it converges faster over time.
 *
 * Writes go through supabaseAdmin (server-only); reads use the public-read RLS
 * policy. Everything is best-effort — no Supabase / unmigrated table just means
 * the demo runs without long-term memory.
 *
 * (Retrieval here is by category match. The honest production upgrade is
 * embeddings + vector similarity; category keys keep the demo legible.)
 */

export async function retrieveLessons(
  req: Request,
  category: string,
  limit = 5,
): Promise<string[]> {
  if (!supabaseConfigured) return [];
  try {
    const { data: ctx, error } = await createSupabaseContext<Database>(req, { auth: "none" });
    if (error || !ctx) return [];
    const { data } = await ctx.supabase
      .from("agent_lessons")
      .select("lesson")
      .eq("category", category)
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data ?? []).map((r) => r.lesson);
  } catch {
    return [];
  }
}

export async function saveLesson(
  req: Request,
  entry: { category: string; lesson: string; challenge_id: string },
): Promise<void> {
  if (!supabaseConfigured) return;
  try {
    const { data: ctx, error } = await createSupabaseContext<Database>(req, { auth: "none" });
    if (error || !ctx) return;
    await ctx.supabaseAdmin.from("agent_lessons").insert(entry);
  } catch {
    // table not migrated yet — non-fatal
  }
}

export async function countLessons(req: Request): Promise<number> {
  if (!supabaseConfigured) return 0;
  try {
    const { data: ctx, error } = await createSupabaseContext<Database>(req, { auth: "none" });
    if (error || !ctx) return 0;
    const { count } = await ctx.supabase
      .from("agent_lessons")
      .select("*", { count: "exact", head: true });
    return count ?? 0;
  } catch {
    return 0;
  }
}
