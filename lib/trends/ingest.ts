import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { RegionCode } from "./calendar";
import { calendarSource } from "./sources/calendar";
import { googleNewsSource, newsScope } from "./sources/google-news";
import { googleTrendsSource } from "./sources/google-trends";
import { rssFeeds, rssSource } from "./sources/rss";
import type { TrendInput, TrendSource } from "./sources/types";

/** All registered ingestion sources. Add a source by implementing TrendSource and listing it here. */
export const SOURCES: TrendSource[] = [calendarSource, googleTrendsSource, googleNewsSource, rssSource];

const inflight = new Map<string, Promise<number>>();

/**
 * Fetch one source scope and upsert its rows, unless it was fetched within the source's TTL.
 * Failures are recorded and never thrown: trends are an enhancement, not a dependency.
 */
export async function ingest(source: TrendSource, scope: string, opts: { force?: boolean } = {}): Promise<number> {
  if (!source.enabled()) return 0;
  const key = `${source.id}|${scope}`;
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    const db = supabaseAdmin();
    if (!opts.force) {
      const { data: last } = await db.from("trend_ingestions").select("fetched_at, status").eq("source", source.id).eq("scope", scope).maybeSingle();
      // Back off for the full TTL after success, and for a quarter of it after an error.
      const ttl = last?.status === "ok" ? source.ttlMs : source.ttlMs / 4;
      if (last && Date.now() - Date.parse(last.fetched_at) < ttl) return 0;
    }
    try {
      const items = await source.fetch(scope);
      if (items.length) {
        const rows = dedupe(items).map((t) => toRow(source.id, scope, t));
        const { error } = await db.from("trends").upsert(rows, { onConflict: "source,external_id" });
        if (error) throw new Error(error.message);
      }
      await db.from("trend_ingestions").upsert({ source: source.id, scope, fetched_at: new Date().toISOString(), status: "ok", items: items.length, error: null });
      return items.length;
    } catch (err) {
      console.warn(`[trends] ${source.id} (${scope}) failed:`, (err as Error).message);
      await db.from("trend_ingestions").upsert({ source: source.id, scope, fetched_at: new Date().toISOString(), status: "error", items: 0, error: (err as Error).message.slice(0, 500) });
      return 0;
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

function dedupe(items: TrendInput[]) {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.externalId) ? false : (seen.add(i.externalId), true)));
}

function toRow(source: string, scope: string, t: TrendInput) {
  return {
    source,
    scope,
    external_id: t.externalId.slice(0, 500),
    kind: t.kind,
    title: t.title.slice(0, 300),
    summary: t.summary?.slice(0, 600) ?? null,
    category: t.category ?? null,
    source_name: t.sourceName,
    source_url: t.sourceUrl ?? null,
    regions: t.regions,
    starts_on: t.startsOn ?? null,
    ends_on: t.endsOn ?? null,
    business_categories: t.businessCategories ?? [],
    relevance: t.relevance ?? 0.5,
    verified: true,
    approximate: !!t.approximate,
    meta: t.meta ?? {},
    fetched_at: new Date().toISOString(),
  };
}

/** Industry query used for news searches, derived from the brand's industry. */
export function industryQuery(industry: string) {
  return industry
    .replace(/[&/|,;:()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 4)
    .join(" ")
    .toLowerCase();
}

/** Refresh everything relevant to one brand (throttled per source/scope). */
export async function refreshForBrand(region: RegionCode, industry: string | null) {
  const jobs: Promise<number>[] = [ingest(calendarSource, "global"), ingest(googleTrendsSource, region)];
  const q = industry ? industryQuery(industry) : "";
  if (q) jobs.push(ingest(googleNewsSource, newsScope(region, q)));
  for (const f of rssFeeds()) jobs.push(ingest(rssSource, f.name));
  await Promise.all(jobs);
}

/** Scheduled refresh of shared scopes (calendar, trending searches per region, custom feeds). */
export async function refreshShared(regions: RegionCode[]) {
  const results: Record<string, number> = {};
  results.calendar = await ingest(calendarSource, "global", { force: true });
  for (const r of regions) results[`google-trends:${r}`] = await ingest(googleTrendsSource, r);
  for (const f of rssFeeds()) results[`rss:${f.name}`] = await ingest(rssSource, f.name);
  // Drop stale live/news rows; keep the calendar.
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  await supabaseAdmin().from("trends").delete().neq("kind", "seasonal").lt("ends_on", cutoff);
  return results;
}
