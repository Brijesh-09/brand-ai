/** Dev tool: compute and store trend picks for the latest signed-in brand (real DB + sources). */
import { createClient } from "@supabase/supabase-js";
import type { BrandProfile } from "@/lib/schemas";
import { brandRegion, strategyHistory } from "@/lib/strategy/history";
import { computeTrendPicks } from "@/lib/trends/personalize";

(async () => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: row } = await db.from("brands").select("*").eq("status", "ready").not("user_id", "is", null).order("updated_at", { ascending: false }).limit(1).single();
  const region = brandRegion(row!);
  const t = Date.now();
  const history = await strategyHistory(row!);
  const picks = await computeTrendPicks({ profile: row!.profile as BrandProfile, goal: row!.goal, region, history: history.texts, user: "dev" });
  await db.from("brands").update({ trend_picks: picks, trend_picks_at: picks.generatedAt, region }).eq("id", row!.id);
  const { count } = await db.from("trends").select("id", { count: "exact", head: true });
  console.log(`region ${region}; ${count} trends stored; ${picks.liveConsidered} live/news considered; ${picks.picks.length} picks in ${Math.round((Date.now() - t) / 1000)}s`);
  for (const p of picks.picks) console.log(`- [${p.trend.kind}] ${p.trend.title} (${p.trend.date}) → [${p.idea.suggestedFormat}] ${p.idea.title} | score ${p.idea.score?.total} | ${p.idea.why}`);
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
