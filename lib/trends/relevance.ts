import type { BrandProfile } from "@/lib/schemas";
import { brandText } from "@/lib/strategy/select";
import { CALENDAR, daysUntil, occurrence, upcomingEvents, type RegionCode } from "./calendar";

/** A trend as given to the strategist (idea generation or trend picks). */
export type TrendRef = {
  /** Short reference the model echoes back (T1, T2…). */
  ref: string;
  id: string;
  kind: "seasonal" | "live" | "news";
  title: string;
  summary: string | null;
  category: string | null;
  date: string | null;
  endsOn: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  approximate: boolean;
  leadDays: number;
  businessCategories: string[];
  regions: string[];
  fetchedAt?: string | null;
};

/** 0..1 keyword match between a trend's business categories and the brand. */
export function categoryMatch(categories: string[], profile: BrandProfile) {
  if (!categories.length) return 0.4;
  const text = brandText(profile);
  return categories.some((c) => text.includes(c.toLowerCase())) ? 1 : 0;
}

/** Deterministic pre-score used to shortlist trends before any AI call. */
export function preScore(t: TrendRef, profile: BrandProfile, region: RegionCode, today = new Date()) {
  const match = categoryMatch(t.businessCategories, profile);
  const regional = t.regions.includes(region) ? 1 : t.regions.includes("GLOBAL") ? 0.7 : 0.3;
  let time = 0.5;
  if (t.date) {
    const d = daysUntil(t.date, today);
    if (t.kind === "seasonal") {
      const ongoing = d < 0 && t.endsOn && daysUntil(t.endsOn, today) >= 0;
      time = ongoing ? 0.7 : d < 0 ? 0 : d <= t.leadDays ? 1 - d / (t.leadDays * 3) : Math.max(0.1, 0.6 - (d - t.leadDays) / 100);
    } else {
      const age = -d;
      time = age <= 1 ? 1 : age <= 3 ? 0.8 : age <= 7 ? 0.5 : 0.2;
    }
  }
  const kindBias = t.kind === "news" ? 0.1 : t.kind === "seasonal" ? 0.05 : 0;
  return 0.45 * match + 0.25 * regional + 0.3 * time + kindBias;
}

/** Most relevant upcoming calendar events for a brand, straight from the calendar (no I/O). */
export function seasonalRefs(profile: BrandProfile, region: RegionCode, n = 4, today = new Date()): TrendRef[] {
  const refs: TrendRef[] = upcomingEvents({ today, horizonDays: 75, region }).map((o, i) => ({
    ref: `S${i + 1}`,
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
  }));
  return refs
    .map((r) => ({ r, s: preScore(r, profile, region, today) }))
    .filter((x) => x.s > 0.35)
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map((x, i) => ({ ...x.r, ref: `S${i + 1}` }));
}

export function trendLine(t: TrendRef, today = new Date()) {
  const when = t.date
    ? t.kind === "seasonal"
      ? (() => {
          const d = daysUntil(t.date, today);
          return d < 0 ? "happening now" : d === 0 ? "today" : `in ${d} days (${t.date}${t.approximate ? ", date approximate" : ""})`;
        })()
      : `reported ${t.date}`
    : "";
  const kind = t.kind === "seasonal" ? "Seasonal event" : t.kind === "live" ? "Verified trending search" : "Verified news headline";
  return `[${t.ref}] ${kind}: "${t.title}" ${when}${t.summary ? ` — ${t.summary}` : ""}${t.sourceName && t.kind !== "seasonal" ? ` (source: ${t.sourceName})` : ""}`;
}

/** Resolve a calendar event id ("cal:<key>:<date>") to a trend reference. */
export function calendarRef(id: string): TrendRef | null {
  const m = /^cal:([a-z0-9-]+):(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (!m) return null;
  const e = CALENDAR.find((x) => x.key === m[1]);
  if (!e) return null;
  const o = occurrence(e, Number(m[2].slice(0, 4)));
  if (!o || o.start !== m[2]) return null;
  return {
    ref: "F1",
    id,
    kind: "seasonal",
    title: e.title,
    summary: e.summary,
    category: e.category,
    date: o.start,
    endsOn: o.end,
    sourceName: "Seasonal calendar",
    sourceUrl: null,
    approximate: !!e.approximate,
    leadDays: e.leadDays,
    businessCategories: e.businessCategories,
    regions: e.regions,
  };
}
