import { config } from "@/lib/config";
import { safeFetch } from "@/lib/security/url";
import { isRegion, type RegionCode } from "../calendar";
import { parseRss } from "../rss";
import type { TrendInput, TrendSource } from "./types";

/**
 * Custom public RSS feeds configured with TREND_RSS_FEEDS, as a JSON array of
 * { "name": "…", "url": "https://…", "region": "IN", "categories": ["interior"] }.
 * Scope = feed name.
 */
type Feed = { name: string; url: string; region?: string; categories?: string[] };

export function rssFeeds(): Feed[] {
  try {
    const list = JSON.parse(config.trends.rssFeeds || "[]") as Feed[];
    return Array.isArray(list) ? list.filter((f) => f && typeof f.name === "string" && /^https:\/\//.test(f.url)) : [];
  } catch {
    return [];
  }
}

export const rssSource: TrendSource = {
  id: "rss",
  kind: "news",
  ttlMs: 6 * 3_600_000,
  enabled: () => rssFeeds().length > 0,
  async fetch(scope) {
    const feed = rssFeeds().find((f) => f.name === scope);
    if (!feed) return [];
    const res = await safeFetch(feed.url, { accept: "application/rss+xml, application/xml, text/xml", maxBytes: 3_000_000, timeoutMs: 10_000 });
    if (res.status !== 200) throw new Error(`RSS ${feed.name} ${res.status}`);
    const region: RegionCode = isRegion(feed.region) ? feed.region : "GLOBAL";
    return parseRss(res.body.toString("utf8"), 20).map((it): TrendInput => {
      const d = it.pubDate ? new Date(it.pubDate) : new Date();
      const start = (isNaN(d.getTime()) ? new Date() : d).toISOString().slice(0, 10);
      return {
        externalId: `${feed.name}:${it.link ?? it.title}`,
        kind: "news",
        title: it.title,
        category: "News",
        sourceName: feed.name,
        sourceUrl: it.link,
        regions: [region],
        startsOn: start,
        endsOn: new Date(Date.parse(start) + 10 * 86_400_000).toISOString().slice(0, 10),
        businessCategories: feed.categories ?? [],
      };
    });
  },
};
