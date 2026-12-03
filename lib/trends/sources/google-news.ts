import { config } from "@/lib/config";
import { safeFetch } from "@/lib/security/url";
import { isRegion } from "../calendar";
import { parseRss } from "../rss";
import type { TrendInput, TrendSource } from "./types";

const LOCALE: Record<string, { hl: string; gl: string }> = {
  IN: { hl: "en-IN", gl: "IN" },
  US: { hl: "en-US", gl: "US" },
  GB: { hl: "en-GB", gl: "GB" },
  CA: { hl: "en-CA", gl: "CA" },
  AU: { hl: "en-AU", gl: "AU" },
  AE: { hl: "en-AE", gl: "AE" },
  SG: { hl: "en-SG", gl: "SG" },
  GLOBAL: { hl: "en-US", gl: "US" },
};

/** Scope for an industry news query: "<REGION>|<query>". */
export const newsScope = (region: string, query: string) => `${region}|${query.toLowerCase().trim()}`;

/**
 * Google News search RSS (free, no key) for recent industry headlines. Scope = "<REGION>|<query>".
 * Headlines link to the original publisher; nothing is summarised beyond the headline.
 */
export const googleNewsSource: TrendSource = {
  id: "google-news",
  kind: "news",
  ttlMs: 12 * 3_600_000,
  enabled: () => config.trends.sources.includes("google-news"),
  async fetch(scope) {
    const [regionRaw, query] = scope.split("|");
    const region = isRegion(regionRaw) ? regionRaw : "GLOBAL";
    const loc = LOCALE[region];
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:14d`)}&hl=${loc.hl}&gl=${loc.gl}&ceid=${loc.gl}:${loc.hl.split("-")[0]}`;
    const res = await safeFetch(url, { accept: "application/rss+xml, application/xml, text/xml", maxBytes: 2_000_000, timeoutMs: 10_000 });
    if (res.status !== 200) throw new Error(`Google News RSS ${res.status}`);
    return parseRss(res.body.toString("utf8"), 15).map((it): TrendInput => {
      const d = it.pubDate ? new Date(it.pubDate) : new Date();
      const start = (isNaN(d.getTime()) ? new Date() : d).toISOString().slice(0, 10);
      const title = it.source && it.title.endsWith(` - ${it.source}`) ? it.title.slice(0, -(it.source.length + 3)) : it.title;
      return {
        externalId: `${scope}:${it.link ?? title}`,
        kind: "news",
        title,
        summary: null,
        category: "Industry news",
        sourceName: it.source ?? "Google News",
        sourceUrl: it.link,
        regions: [region],
        startsOn: start,
        endsOn: new Date(Date.parse(start) + 10 * 86_400_000).toISOString().slice(0, 10),
        businessCategories: [query.toLowerCase()],
        relevance: 0.5,
        meta: { query, publisherUrl: it.sourceUrl },
      };
    });
  },
};
