import "server-only";
import type { ContentIdea } from "@/lib/schemas";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isRegion, regionFromWebsite, type RegionCode } from "@/lib/trends/calendar";

type BrandRowLike = { id: string; ideas?: unknown; idea_history?: unknown; region?: unknown; website_url?: unknown };

/** Everything this brand has been suggested or has created, for originality and variety. */
export async function strategyHistory(row: BrandRowLike) {
  const { data: gens } = await supabaseAdmin()
    .from("generations")
    .select("topic, idea")
    .eq("brand_id", row.id)
    .order("created_at", { ascending: false })
    .limit(40);
  const current = ((row.ideas as ContentIdea[] | null) ?? []).map((i) => `${i.title} — ${i.hook}`);
  const past = ((row.idea_history as string[] | null) ?? []).filter((s) => typeof s === "string");
  const created = (gens ?? []).map((g) => g.topic as string).filter(Boolean);
  const texts = [...new Set([...created, ...current, ...past])].slice(0, 80);
  const recentPatterns = [
    ...(gens ?? []).map((g) => (g.idea as ContentIdea | null)?.patternId),
    ...((row.ideas as ContentIdea[] | null) ?? []).map((i) => i.patternId),
  ].filter((p): p is string => !!p);
  return { texts, recentPatterns };
}

/** Append ideas that are being replaced to the brand's idea history (capped). */
export function nextIdeaHistory(row: BrandRowLike, replaced: ContentIdea[]) {
  const past = ((row.idea_history as string[] | null) ?? []).filter((s) => typeof s === "string");
  return [...replaced.map((i) => `${i.title} — ${i.hook}`), ...past].slice(0, 60);
}

export function brandRegion(row: BrandRowLike): RegionCode {
  return isRegion(row.region) ? row.region : regionFromWebsite((row.website_url as string | null) ?? null);
}
