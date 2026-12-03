import type { RegionCode } from "../calendar";

/** A trend row as produced by a source, before storage. */
export type TrendInput = {
  externalId: string;
  kind: "seasonal" | "live" | "news";
  title: string;
  summary?: string | null;
  category?: string | null;
  sourceName: string;
  sourceUrl?: string | null;
  regions: RegionCode[];
  startsOn?: string | null;
  endsOn?: string | null;
  businessCategories?: string[];
  relevance?: number;
  approximate?: boolean;
  meta?: Record<string, unknown>;
};

/**
 * A pluggable ingestion source. `scope` partitions what is fetched (a region, an industry query…)
 * so refreshes can be throttled per scope. Sources must only return real data from their origin:
 * never synthesize trend volumes or statistics.
 */
export type TrendSource = {
  id: string;
  kind: TrendInput["kind"];
  /** Minimum time between fetches of the same scope. */
  ttlMs: number;
  enabled(): boolean;
  fetch(scope: string): Promise<TrendInput[]>;
};
