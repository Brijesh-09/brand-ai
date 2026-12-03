import { config } from "@/lib/config";
import { safeFetch } from "@/lib/security/url";
import { isRegion } from "../calendar";
import { parseRss } from "../rss";
import type { TrendInput, TrendSource } from "./types";

/**
 * Google Trends "trending now" public RSS (free, no key). Scope = region code.
 * Only titles, dates and linked news articles are stored; traffic figures are kept as the
 * source reported them in meta and never shown as our own statistics.
 */
export const googleTrendsSource: TrendSource = {
  id: "google-trends",
  kind: "live",
  ttlMs: 3 * 3_600_000,
  enabled: () => config.trends.sources.includes("google-trends"),
  async fetch(scope) {
    const geo = scope === "GLOBAL" ? "US" : scope;
    const res = await safeFetch(`https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`, { accept: "application/rss+xml, application/xml, text/xml", maxBytes: 2_000_000, timeoutMs: 10_000 });
    if (res.status !== 200) throw new Error(`Google Trends RSS ${res.status}`);
    const region = isRegion(scope) ? scope : "GLOBAL";
    return parseRss(res.body.toString("utf8"), 30).map((it): TrendInput => {
      const day = it.pubDate ? new Date(it.pubDate) : new Date();
      const start = (isNaN(day.getTime()) ? new Date() : day).toISOString().slice(0, 10);
      const end = new Date(Date.parse(start) + 3 * 86_400_000).toISOString().slice(0, 10);
      const newsTitle = it.fields["ht:news_item_title"]?.[0] ?? null;
      const newsUrl = it.fields["ht:news_item_url"]?.[0] ?? null;
      const newsSource = it.fields["ht:news_item_source"]?.[0] ?? null;
      return {
        externalId: `${region}:${it.title.toLowerCase()}:${start}`,
        kind: "live",
        title: it.title,
        summary: newsTitle ? `In the news: ${newsTitle}${newsSource ? ` (${newsSource})` : ""}` : null,
        category: "Trending search",
        sourceName: "Google Trends",
        sourceUrl: newsUrl ?? `https://trends.google.com/trending?geo=${geo}`,
        regions: [region],
        startsOn: start,
        endsOn: end,
        relevance: 0.5,
        meta: { approxTraffic: it.fields["ht:approx_traffic"]?.[0] ?? null, newsSource },
      };
    });
  },
};
