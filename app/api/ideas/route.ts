import { z } from "zod";
import { generateIdeas } from "@/lib/ai/ideas";
import { handle, HttpError, json } from "@/lib/http";
import type { BrandProfile, ContentIdea } from "@/lib/schemas";
import { requireViewer } from "@/lib/security/identity";
import { brandRegion, nextIdeaHistory, strategyHistory } from "@/lib/strategy/history";
import { patternById } from "@/lib/strategy/patterns";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { TrendPicks } from "@/lib/trends/personalize";
import { calendarRef } from "@/lib/trends/relevance";
import { reserveUsage } from "@/lib/usage";
import { currentBrandRow } from "@/lib/views";

export const maxDuration = 120;

const Body = z
  .object({
    /** Only ideas using this content pattern. */
    patternId: z.string().max(60).nullish(),
    /** Only ideas built around this seasonal event ("cal:<key>:<date>"). */
    eventId: z.string().max(80).nullish(),
  })
  .default({});

/** Refresh the personalised, ranked content ideas for the current brand. */
export const POST = handle(async (req: Request) => {
  const body = Body.parse(await req.json().catch(() => ({})));
  const viewer = await requireViewer();
  const row = await currentBrandRow(viewer);
  if (!row || row.status !== "ready" || !row.profile) throw new HttpError(404, "Scan your website first.");
  if (body.patternId && !patternById(body.patternId)) throw new HttpError(400, "Unknown content pattern.");
  const focusTrend = body.eventId ? calendarRef(body.eventId) : null;
  if (body.eventId && !focusTrend) throw new HttpError(400, "Unknown event.");
  await reserveUsage(viewer, "ideas");

  const history = await strategyHistory(row);
  // Live/news trends already personalised for this brand can inspire evergreen ideas too.
  const picks = (row.trend_picks as TrendPicks | null)?.picks ?? [];
  const liveTrends = picks
    .filter((p) => p.trend.kind !== "seasonal")
    .slice(0, 3)
    .map((p, i) => ({ ref: `T${i + 1}`, id: p.trend.id, kind: p.trend.kind, title: p.trend.title, summary: p.trend.summary, category: p.trend.category, date: p.trend.date, endsOn: p.trend.endsOn, sourceName: p.trend.sourceName, sourceUrl: p.trend.sourceUrl, approximate: p.trend.approximate, leadDays: 7, businessCategories: [], regions: [] }));

  const ideas = await generateIdeas(row.profile as BrandProfile, history.texts, viewer.subject, (row.goal as string | null) ?? null, {
    region: brandRegion(row),
    recentPatterns: history.recentPatterns,
    focusPatternId: body.patternId ?? null,
    focusTrend,
    trends: liveTrends,
  });
  await supabaseAdmin()
    .from("brands")
    .update({ ideas, idea_history: nextIdeaHistory(row, (row.ideas as ContentIdea[]) ?? []) })
    .eq("id", row.id);
  return json({ ideas });
});
