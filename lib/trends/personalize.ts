import "server-only";
import { z } from "zod";
import { brandBrief, candidateToIdea, IdeaCandidateSchema, STRATEGIST_RULES } from "@/lib/ai/ideas";
import { structured } from "@/lib/ai/llm";
import { config } from "@/lib/config";
import type { BrandProfile, ContentIdea } from "@/lib/schemas";
import { playbookBrief } from "@/lib/strategy/playbooks";
import { scoreIdea, tokens } from "@/lib/strategy/rank";
import { patternCard, patternShortlist, scorePatterns } from "@/lib/strategy/select";
import { PATTERNS } from "@/lib/strategy/patterns";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { daysUntil, REGIONS, upcomingEvents, type RegionCode } from "./calendar";
import { industryQuery, refreshForBrand } from "./ingest";
import { preScore, trendLine, type TrendRef } from "./relevance";
import { newsScope } from "./sources/google-news";

/** A trend as shown in the UI. */
export type TrendCard = {
  id: string;
  kind: "seasonal" | "live" | "news";
  title: string;
  summary: string | null;
  category: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  date: string | null;
  endsOn: string | null;
  approximate: boolean;
  fetchedAt: string | null;
};

export type TrendPick = { trend: TrendCard; idea: ContentIdea };

export type TrendPicks = {
  region: RegionCode;
  generatedAt: string;
  picks: TrendPick[];
  /** How many verified live/news items were considered. */
  liveConsidered: number;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

type TrendRow = {
  id: string;
  kind: TrendRef["kind"];
  title: string;
  summary: string | null;
  category: string | null;
  source_name: string | null;
  source_url: string | null;
  regions: string[];
  starts_on: string | null;
  ends_on: string | null;
  business_categories: string[];
  approximate: boolean;
  meta: { leadDays?: number } | null;
  fetched_at: string;
};

function toRef(r: TrendRow, i: number): TrendRef {
  return {
    ref: `T${i + 1}`,
    id: r.id,
    kind: r.kind,
    title: r.title,
    summary: r.summary,
    category: r.category,
    date: r.starts_on,
    endsOn: r.ends_on,
    sourceName: r.source_name,
    sourceUrl: r.source_url,
    approximate: r.approximate,
    leadDays: r.meta?.leadDays ?? 14,
    businessCategories: r.business_categories ?? [],
    regions: r.regions ?? [],
    fetchedAt: r.fetched_at,
  };
}

export function toCard(t: TrendRef): TrendCard {
  return { id: t.id, kind: t.kind, title: t.title, summary: t.summary, category: t.category, sourceName: t.sourceName, sourceUrl: t.sourceUrl, date: t.date, endsOn: t.endsOn, approximate: t.approximate, fetchedAt: t.fetchedAt ?? null };
}

/** Stored trends relevant to a region and industry (seasonal, live searches, industry news). */
export async function loadTrendCandidates(region: RegionCode, industry: string | null, today = new Date()) {
  const db = supabaseAdmin();
  const regions = region === "GLOBAL" ? ["GLOBAL"] : [region, "GLOBAL"];
  const t = iso(today);
  const [seasonal, live, news] = await Promise.all([
    db.from("trends").select("*").eq("kind", "seasonal").gte("ends_on", t).lte("starts_on", iso(new Date(today.getTime() + 75 * 86_400_000))).overlaps("regions", regions).limit(60),
    db.from("trends").select("*").eq("kind", "live").gte("starts_on", iso(new Date(today.getTime() - 3 * 86_400_000))).overlaps("regions", [region === "GLOBAL" ? "GLOBAL" : region]).order("fetched_at", { ascending: false }).limit(30),
    industry
      ? db.from("trends").select("*").eq("kind", "news").eq("scope", newsScope(region, industryQuery(industry))).gte("starts_on", iso(new Date(today.getTime() - 14 * 86_400_000))).order("starts_on", { ascending: false }).limit(15)
      : Promise.resolve({ data: [] as TrendRow[] }),
  ]);
  const rows = [...((seasonal.data as TrendRow[]) ?? []), ...((live.data as TrendRow[]) ?? []), ...((news.data as TrendRow[]) ?? [])];
  return rows.map(toRef);
}

const PicksSchema = z.object({
  picks: z.array(IdeaCandidateSchema).describe("One idea per trend that genuinely fits this business (at most 8)"),
});

/**
 * Personalise trends for a brand: refresh sources (throttled), shortlist deterministically,
 * then one fast Gemini call turns the relevant ones into brand-specific ideas. Irrelevant
 * trends are dropped; nothing is invented about a trend beyond its title and source.
 */
export async function computeTrendPicks(opts: { profile: BrandProfile; goal: string | null; region: RegionCode; history: string[]; user?: string }): Promise<TrendPicks> {
  const { profile, goal, region } = opts;
  await refreshForBrand(region, profile.industry).catch(() => {});
  const today = new Date();
  const all = await loadTrendCandidates(region, profile.industry, today);
  const byKind = (k: TrendRef["kind"], n: number) =>
    all
      .filter((t) => t.kind === k)
      .map((t) => ({ t, s: preScore(t, profile, region, today) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, n)
      .map((x) => x.t);
  const seasonal = byKind("seasonal", 8);
  const live = byKind("live", 10);
  const news = byKind("news", 6);
  const shortlist = [...seasonal, ...news, ...live].map((t, i) => ({ ...t, ref: `T${i + 1}` }));
  const generatedAt = new Date().toISOString();
  if (!shortlist.length) return { region, generatedAt, picks: [], liveConsidered: 0 };

  const patterns = patternShortlist(scorePatterns({ profile, goal, timely: true }), 12);
  if (!patterns.some((p) => p.pattern.id === "trend-twist")) patterns.push({ pattern: PATTERNS.find((p) => p.id === "trend-twist")!, score: 0, why: [] });

  const res = await structured({
    schema: PicksSchema,
    name: "trend_picks",
    tier: "fast",
    user: opts.user,
    system: `${STRATEGIST_RULES}

You are reviewing trends and upcoming moments for this business. For each listed trend that has a genuine, natural connection to the business, its audience and its goal, create ONE idea built around it (trendRef = its reference). Skip anything that does not fit: most trending searches (sports results, celebrities, politics, accidents, tragedies) will not fit a business and must be skipped. Prefer seasonal moments within their lead time and industry news the audience cares about. At most 8 ideas, best first.

${playbookBrief(goal)}

PATTERNS (pick by id):
${patterns.map((p) => patternCard(p.pattern)).join("\n")}`,
    input: `${brandBrief(profile, goal)}
Region: ${REGIONS.find((r) => r.code === region)?.label ?? "Global"}
Today: ${iso(today)}

TRENDS:
${shortlist.map((t) => trendLine(t, today)).join("\n")}
${opts.history.length ? `\nAlready suggested or created (avoid repeating):\n- ${opts.history.slice(0, 30).join("\n- ")}` : ""}`,
  });

  const history = opts.history.map((h) => tokens(h));
  const seen = new Set<string>();
  const picks: TrendPick[] = [];
  for (const c of res.picks) {
    const t = shortlist.find((x) => x.ref === c.trendRef);
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    const idea = candidateToIdea(c, goal, shortlist, "trend-twist");
    idea.score = scoreIdea(idea, { goal, relevance: c.brandRelevance, history, leadDays: t.leadDays });
    if (c.brandRelevance <= 2) continue;
    picks.push({ trend: toCard(t), idea });
  }
  picks.sort((a, b) => (b.idea.score?.total ?? 0) - (a.idea.score?.total ?? 0));
  return { region, generatedAt, picks: picks.slice(0, 8), liveConsidered: live.length + news.length };
}

/** Upcoming calendar events for the region, ranked for the brand (no AI, no I/O). */
export function upcomingForBrand(profile: BrandProfile, region: RegionCode, n = 12, today = new Date()): (TrendCard & { daysUntil: number; relevance: number })[] {
  return upcomingEvents({ today, horizonDays: 120, region })
    .map((o) => {
      const ref: TrendRef = {
        ref: "",
        id: `cal:${o.event.key}:${o.start}`,
        kind: "seasonal",
        title: o.event.title,
        summary: o.event.summary,
        category: o.event.category,
        date: o.start,
        endsOn: o.end,
        sourceName: "Seasonal calendar",
        sourceUrl: null,
        approximate: !!o.event.approximate,
        leadDays: o.event.leadDays,
        businessCategories: o.event.businessCategories,
        regions: o.event.regions,
      };
      return { ...toCard(ref), daysUntil: daysUntil(o.start, today), relevance: Math.round(preScore(ref, profile, region, today) * 100) / 100 };
    })
    .filter((e) => e.relevance >= 0.3)
    .slice(0, n);
}

export function picksFresh(stored: TrendPicks | null | undefined, at: string | null | undefined, region: RegionCode) {
  return !!stored && !!at && stored.region === region && Date.now() - Date.parse(at) < config.trends.picksTtlMs;
}
