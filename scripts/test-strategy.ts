/**
 * Dev check for the strategy + trend engines without writing to the database:
 *   npm run test:strategy            (calendar, patterns, live sources, ideas for the latest brand)
 */
import { createClient } from "@supabase/supabase-js";
import { generateIdeas } from "@/lib/ai/ideas";
import type { BrandProfile } from "@/lib/schemas";
import { PATTERNS } from "@/lib/strategy/patterns";
import { patternShortlist, scorePatterns } from "@/lib/strategy/select";
import { occurrence, CALENDAR, regionFromWebsite } from "@/lib/trends/calendar";
import { industryQuery } from "@/lib/trends/ingest";
import { seasonalRefs } from "@/lib/trends/relevance";
import { googleNewsSource, newsScope } from "@/lib/trends/sources/google-news";
import { googleTrendsSource } from "@/lib/trends/sources/google-trends";
import { upcomingForBrand } from "@/lib/trends/personalize";

(async () => {
  console.log(`patterns: ${PATTERNS.length}`);
  const check = (k: string, y: number) => occurrence(CALENDAR.find((e) => e.key === k)!, y)?.start;
  console.log("dates:", { thanksgiving: check("thanksgiving", 2026), blackFriday: check("black-friday", 2026), cyberMonday: check("cyber-monday", 2026), mothersDay27: check("mothers-day", 2027), fathersDay27: check("fathers-day", 2027), wedding: occurrence(CALENDAR.find((e) => e.key === "wedding-season-in")!, 2026) });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: b } = await db.from("brands").select("profile, goal, website_url").eq("status", "ready").not("user_id", "is", null).order("updated_at", { ascending: false }).limit(1).single();
  const profile = b!.profile as BrandProfile;
  const goal = (b!.goal as string | null) ?? null;
  const region = regionFromWebsite(b!.website_url as string);
  console.log(`\nbrand: ${profile.businessName} (${profile.industry}) region=${region} goal=${goal}`);
  console.log("patterns:", patternShortlist(scorePatterns({ profile, goal }), 8).map((p) => `${p.pattern.id}(${p.score.toFixed(1)})`).join(" "));
  console.log("upcoming:", upcomingForBrand(profile, region, 8).map((e) => `${e.title} ${e.date} r=${e.relevance}`).join(" | "));
  console.log("seasonal refs:", seasonalRefs(profile, region).map((r) => r.title).join(", "));

  const live = await googleTrendsSource.fetch(region).catch((e) => (console.log("google-trends failed:", e.message), []));
  console.log(`\ngoogle-trends ${region}: ${live.length} items, e.g. ${live.slice(0, 5).map((t) => t.title).join(" | ")}`);
  const q = industryQuery(profile.industry);
  const news = await googleNewsSource.fetch(newsScope(region, q)).catch((e) => (console.log("google-news failed:", e.message), []));
  console.log(`google-news "${q}": ${news.length} items, e.g. ${news.slice(0, 3).map((t) => `${t.title} (${t.sourceName}, ${t.startsOn})`).join(" | ")}`);

  const t = Date.now();
  const ideas = await generateIdeas(profile, [], "test", goal, { region });
  console.log(`\nideas in ${Math.round((Date.now() - t) / 1000)}s:`);
  for (const i of ideas) {
    console.log(`- [${i.suggestedFormat}] ${i.title}  (${i.patternName}; score ${i.score?.total} rel ${i.score?.relevance} goal ${i.score?.goal} time ${i.score?.timeliness} orig ${i.score?.originality})${i.trend ? ` trend: ${i.trend.title}` : ""}`);
    console.log(`    hook: ${i.hook}\n    objective: ${i.objective}\n    visual: ${i.visual}\n    cta: ${i.cta}\n    why: ${i.why}`);
  }
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
