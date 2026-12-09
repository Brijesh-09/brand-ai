import { z } from "zod";
import { config } from "@/lib/config";
import { HttpError } from "@/lib/errors";
import { handle, json } from "@/lib/http";
import type { BrandProfile } from "@/lib/schemas";
import { requireViewer, type Viewer } from "@/lib/security/identity";
import { brandRegion, strategyHistory } from "@/lib/strategy/history";
import { patternShortlist, scorePatterns } from "@/lib/strategy/select";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isRegion, REGIONS, type RegionCode } from "@/lib/trends/calendar";
import { computeTrendPicks, picksFresh, upcomingForBrand, type TrendPicks } from "@/lib/trends/personalize";
import { reserveUsage } from "@/lib/usage";
import { currentBrandRow, withSupportedFormat } from "@/lib/views";

export const maxDuration = 120;

type BrandRow = NonNullable<Awaited<ReturnType<typeof currentBrandRow>>>;

async function build(viewer: Viewer, row: BrandRow, opts: { region?: RegionCode; force?: boolean }) {
  const profile = row.profile as BrandProfile;
  const goal = (row.goal as string | null) ?? null;
  const region = opts.region ?? brandRegion(row);
  let picks = row.trend_picks as TrendPicks | null;
  let error: string | null = null;

  if (opts.force || !picksFresh(picks, row.trend_picks_at as string | null, region)) {
    try {
      // One fast AI call per brand per refresh window (cached on the brand row).
      await reserveUsage(viewer, "ideas");
      const history = await strategyHistory(row);
      picks = await computeTrendPicks({ profile, goal, region, history: history.texts, user: viewer.subject });
      await supabaseAdmin().from("brands").update({ trend_picks: picks, trend_picks_at: picks.generatedAt, region }).eq("id", row.id);
    } catch (err) {
      if (err instanceof HttpError && err.status !== 429) throw err;
      console.warn("[trends] personalisation failed", err);
      error = err instanceof HttpError ? err.message : "We couldn't personalise trends right now. Showing your seasonal calendar instead.";
      if (picks?.region !== region) picks = null;
    }
  }

  const patterns = patternShortlist(scorePatterns({ profile, goal }), 6).map((s) => ({
    id: s.pattern.id,
    name: s.pattern.name,
    category: s.pattern.category,
    summary: s.pattern.summary,
    formats: s.pattern.formats,
    hook: s.pattern.hooks[0],
  }));

  return {
    region,
    regions: REGIONS,
    picks: (picks?.picks ?? []).map((p) => ({ ...p, idea: withSupportedFormat(p.idea) })),
    generatedAt: picks?.generatedAt ?? null,
    liveConsidered: picks?.liveConsidered ?? 0,
    liveSources: config.trends.sources,
    upcoming: upcomingForBrand(profile, region),
    patterns,
    error,
  };
}

async function readyBrand(viewer: Viewer) {
  const row = await currentBrandRow(viewer);
  if (!row || row.status !== "ready" || !row.profile) throw new HttpError(404, "Scan your website first.");
  return row;
}

/** Personalised trends, seasonal calendar and best-fit content patterns for the current brand. */
export const GET = handle(async () => {
  const viewer = await requireViewer();
  const row = await readyBrand(viewer);
  return json(await build(viewer, row, {}));
});

const Body = z.object({ region: z.string().refine(isRegion, "Unknown region").optional(), refresh: z.boolean().optional() });

/** Change the brand's region and/or force a refresh of its trend picks. */
export const POST = handle(async (req: Request) => {
  const body = Body.parse(await req.json().catch(() => ({})));
  const viewer = await requireViewer();
  const row = await readyBrand(viewer);
  const region = body.region as RegionCode | undefined;
  if (region && region !== row.region) await supabaseAdmin().from("brands").update({ region }).eq("id", row.id);
  return json(await build(viewer, { ...row, region: region ?? row.region }, { region, force: !!body.refresh }));
});
