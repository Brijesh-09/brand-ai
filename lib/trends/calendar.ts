/**
 * Curated seasonal calendar: festivals, holidays, shopping moments, awareness days and seasons.
 * Dates are computed from rules; movable festivals use a per-year table (extend it each year).
 * Events marked `approximate` depend on moon sighting or local custom.
 */
export type RegionCode = "GLOBAL" | "IN" | "US" | "GB" | "CA" | "AU" | "AE" | "SG";

export const REGIONS: { code: RegionCode; label: string }[] = [
  { code: "GLOBAL", label: "Global" },
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "CA", label: "Canada" },
  { code: "AU", label: "Australia" },
  { code: "AE", label: "UAE" },
  { code: "SG", label: "Singapore" },
];

export type EventCategory = "festival" | "holiday" | "shopping" | "awareness" | "season";

type DateRule =
  | { kind: "fixed"; month: number; day: number }
  | { kind: "nth-weekday"; month: number; weekday: number; n: number; offsetDays?: number }
  | { kind: "table"; dates: Record<number, string> }
  | { kind: "range"; from: [number, number]; to: [number, number] };

export type CalendarEvent = {
  key: string;
  title: string;
  category: EventCategory;
  regions: RegionCode[];
  rule: DateRule;
  /** Days of lead time worth posting before the date. */
  leadDays: number;
  summary: string;
  /** Business keywords it is most relevant to; empty = broadly relevant. */
  businessCategories: string[];
  approximate?: boolean;
};

const GIFTING = ["retail", "shop", "store", "e-commerce", "ecommerce", "fashion", "beauty", "jewel", "gift", "home", "decor", "candle", "bakery", "chocolate", "food", "restaurant", "cafe", "florist", "apparel"];
const HOME = ["interior", "home", "decor", "furniture", "architect", "real estate", "cleaning", "lighting", "candle"];
const WELLNESS = ["fitness", "gym", "yoga", "health", "wellness", "nutrition", "clinic", "coach", "skincare", "spa", "therapy", "mental"];

export const CALENDAR: CalendarEvent[] = [
  { key: "new-year", title: "New Year", category: "holiday", regions: ["GLOBAL"], rule: { kind: "fixed", month: 1, day: 1 }, leadDays: 14, summary: "Fresh starts, resolutions and plans for the year ahead.", businessCategories: [] },
  { key: "new-year-eve", title: "New Year's Eve", category: "holiday", regions: ["GLOBAL"], rule: { kind: "fixed", month: 12, day: 31 }, leadDays: 10, summary: "Celebrations, year-end reflections and party preparations.", businessCategories: ["restaurant", "cafe", "bar", "event", "fashion", "beauty", "hospitality", "hotel"] },
  { key: "resolutions", title: "New Year resolution season", category: "season", regions: ["GLOBAL"], rule: { kind: "range", from: [1, 1], to: [1, 31] }, leadDays: 10, summary: "People commit to new habits, routines and upgrades.", businessCategories: WELLNESS.concat(["finance", "education", "coach", "software", "saas", "productivity"]) },
  { key: "makar-sankranti", title: "Makar Sankranti & Pongal", category: "festival", regions: ["IN"], rule: { kind: "fixed", month: 1, day: 14 }, leadDays: 7, summary: "Harvest festival: kites, sweets, new clothes and family gatherings.", businessCategories: ["food", "sweet", "bakery", "fashion", "apparel", "home"] },
  { key: "republic-day-in", title: "Republic Day", category: "holiday", regions: ["IN"], rule: { kind: "fixed", month: 1, day: 26 }, leadDays: 5, summary: "National pride and Indian craftsmanship.", businessCategories: [] },
  { key: "lunar-new-year", title: "Lunar New Year", category: "festival", regions: ["GLOBAL", "SG", "US", "CA", "AU"], rule: { kind: "table", dates: { 2026: "2026-02-17", 2027: "2027-02-06" } }, leadDays: 14, summary: "Reunions, gifting, red-and-gold décor and good-luck rituals.", businessCategories: GIFTING.concat(HOME) },
  { key: "valentines", title: "Valentine's Day", category: "festival", regions: ["GLOBAL"], rule: { kind: "fixed", month: 2, day: 14 }, leadDays: 21, summary: "Gifts, dates and celebrating relationships.", businessCategories: GIFTING.concat(["hospitality", "hotel", "spa", "salon", "photograph"]) },
  { key: "womens-day", title: "International Women's Day", category: "awareness", regions: ["GLOBAL"], rule: { kind: "fixed", month: 3, day: 8 }, leadDays: 10, summary: "Celebrating women's achievements and equality.", businessCategories: [] },
  { key: "holi", title: "Holi", category: "festival", regions: ["IN"], rule: { kind: "table", dates: { 2026: "2026-03-04", 2027: "2027-03-22" } }, leadDays: 14, summary: "Festival of colours: celebrations, sweets, white outfits and colour-safe care.", businessCategories: ["fashion", "apparel", "beauty", "skincare", "hair", "food", "sweet", "event", "home", "cleaning"] },
  { key: "eid-al-fitr", title: "Eid al-Fitr", category: "festival", regions: ["GLOBAL", "IN", "AE", "SG", "GB"], rule: { kind: "table", dates: { 2026: "2026-03-20", 2027: "2027-03-10" } }, leadDays: 14, summary: "End of Ramadan: family feasts, new outfits and gifting.", businessCategories: GIFTING, approximate: true },
  { key: "spring-refresh", title: "Spring refresh", category: "season", regions: ["US", "GB", "CA"], rule: { kind: "range", from: [3, 1], to: [4, 30] }, leadDays: 10, summary: "Spring cleaning, home refreshes and new-season wardrobes.", businessCategories: HOME.concat(["fashion", "apparel", "garden", "cleaning"]) },
  { key: "easter", title: "Easter", category: "holiday", regions: ["US", "GB", "CA", "AU"], rule: { kind: "table", dates: { 2026: "2026-04-05", 2027: "2027-03-28" } }, leadDays: 14, summary: "Family gatherings, spring treats and gifting.", businessCategories: ["bakery", "chocolate", "food", "cafe", "restaurant", "gift", "home", "decor"] },
  { key: "earth-day", title: "Earth Day", category: "awareness", regions: ["GLOBAL"], rule: { kind: "fixed", month: 4, day: 22 }, leadDays: 10, summary: "Sustainability, materials and responsible choices.", businessCategories: ["sustainab", "eco", "organic", "fashion", "home", "furniture", "food", "architect", "interior"] },
  { key: "mothers-day", title: "Mother's Day", category: "festival", regions: ["US", "IN", "CA", "AU", "SG"], rule: { kind: "nth-weekday", month: 5, weekday: 0, n: 2 }, leadDays: 21, summary: "Gifts, experiences and gratitude for mothers.", businessCategories: GIFTING.concat(["spa", "salon", "restaurant", "photograph"]) },
  { key: "environment-day", title: "World Environment Day", category: "awareness", regions: ["GLOBAL"], rule: { kind: "fixed", month: 6, day: 5 }, leadDays: 7, summary: "Environmental action and sustainable living.", businessCategories: ["sustainab", "eco", "organic", "architect", "interior", "furniture", "garden"] },
  { key: "fathers-day", title: "Father's Day", category: "festival", regions: ["US", "IN", "GB", "CA", "SG"], rule: { kind: "nth-weekday", month: 6, weekday: 0, n: 3 }, leadDays: 21, summary: "Gifts and experiences celebrating fathers.", businessCategories: GIFTING.concat(["grooming", "tech", "gadget", "fitness"]) },
  { key: "yoga-day", title: "International Yoga Day", category: "awareness", regions: ["GLOBAL", "IN"], rule: { kind: "fixed", month: 6, day: 21 }, leadDays: 10, summary: "Wellbeing, movement and mindful routines.", businessCategories: WELLNESS },
  { key: "summer", title: "Summer season", category: "season", regions: ["US", "GB", "CA"], rule: { kind: "range", from: [6, 1], to: [8, 31] }, leadDays: 14, summary: "Travel, outdoor living, light wardrobes and summer menus.", businessCategories: ["travel", "hospitality", "hotel", "fashion", "food", "cafe", "restaurant", "garden", "outdoor", "skincare"] },
  { key: "monsoon", title: "Monsoon season", category: "season", regions: ["IN"], rule: { kind: "range", from: [6, 15], to: [9, 30] }, leadDays: 10, summary: "Humidity, home care, cosy food and monsoon-ready routines.", businessCategories: HOME.concat(["food", "cafe", "skincare", "hair", "fashion", "furniture", "wood"]) },
  { key: "us-independence", title: "Independence Day (US)", category: "holiday", regions: ["US"], rule: { kind: "fixed", month: 7, day: 4 }, leadDays: 10, summary: "Summer celebrations, cookouts and gatherings.", businessCategories: ["food", "restaurant", "event", "retail", "outdoor"] },
  { key: "in-independence", title: "Independence Day (India)", category: "holiday", regions: ["IN"], rule: { kind: "fixed", month: 8, day: 15 }, leadDays: 7, summary: "National pride, local makers and Indian craft.", businessCategories: [] },
  { key: "back-to-school", title: "Back to school", category: "season", regions: ["US", "GB", "CA", "AU"], rule: { kind: "range", from: [8, 1], to: [9, 15] }, leadDays: 14, summary: "New routines, organisation and fresh starts for families.", businessCategories: ["education", "stationery", "apparel", "kids", "home", "organis", "food", "software"] },
  { key: "teachers-day-in", title: "Teachers' Day", category: "awareness", regions: ["IN"], rule: { kind: "fixed", month: 9, day: 5 }, leadDays: 7, summary: "Gratitude for teachers and mentors.", businessCategories: ["education", "coach", "gift"] },
  { key: "coffee-day", title: "International Coffee Day", category: "awareness", regions: ["GLOBAL"], rule: { kind: "fixed", month: 10, day: 1 }, leadDays: 7, summary: "Coffee culture and rituals.", businessCategories: ["coffee", "cafe", "bakery", "restaurant"] },
  { key: "mental-health-day", title: "World Mental Health Day", category: "awareness", regions: ["GLOBAL"], rule: { kind: "fixed", month: 10, day: 10 }, leadDays: 7, summary: "Mental wellbeing and supportive spaces.", businessCategories: WELLNESS.concat(["interior", "home"]) },
  { key: "food-day", title: "World Food Day", category: "awareness", regions: ["GLOBAL"], rule: { kind: "fixed", month: 10, day: 16 }, leadDays: 7, summary: "Food, sourcing and sustainability.", businessCategories: ["food", "restaurant", "cafe", "bakery", "organic", "farm", "nutrition"] },
  { key: "diwali", title: "Diwali", category: "festival", regions: ["IN", "GB", "SG", "AE", "GLOBAL"], rule: { kind: "table", dates: { 2026: "2026-11-08", 2027: "2027-10-29" } }, leadDays: 28, summary: "Festival of lights: home makeovers, décor, gifting, sweets and new outfits.", businessCategories: GIFTING.concat(HOME) },
  { key: "halloween", title: "Halloween", category: "festival", regions: ["US", "GB", "CA", "AU"], rule: { kind: "fixed", month: 10, day: 31 }, leadDays: 14, summary: "Costumes, parties, treats and spooky décor.", businessCategories: ["food", "bakery", "cafe", "retail", "event", "fashion", "home", "decor"] },
  { key: "wedding-season-in", title: "Wedding season", category: "season", regions: ["IN"], rule: { kind: "range", from: [11, 1], to: [2, 28] }, leadDays: 21, summary: "Weddings, trousseau shopping, gifting and new homes.", businessCategories: ["fashion", "apparel", "jewel", "beauty", "salon", "photograph", "event", "gift", "interior", "home", "furniture", "hospitality"] },
  { key: "singles-day", title: "Singles' Day (11.11)", category: "shopping", regions: ["GLOBAL", "SG"], rule: { kind: "fixed", month: 11, day: 11 }, leadDays: 10, summary: "Major online shopping day across Asia.", businessCategories: ["e-commerce", "ecommerce", "retail", "shop", "fashion", "beauty", "tech"] },
  { key: "thanksgiving", title: "Thanksgiving", category: "holiday", regions: ["US"], rule: { kind: "nth-weekday", month: 11, weekday: 4, n: 4 }, leadDays: 14, summary: "Gratitude, family meals and hosting.", businessCategories: ["food", "restaurant", "bakery", "home", "decor", "hospitality"] },
  { key: "black-friday", title: "Black Friday", category: "shopping", regions: ["GLOBAL", "US", "GB", "CA", "AU", "IN"], rule: { kind: "nth-weekday", month: 11, weekday: 4, n: 4, offsetDays: 1 }, leadDays: 21, summary: "The year's biggest shopping weekend begins.", businessCategories: ["retail", "shop", "e-commerce", "ecommerce", "fashion", "beauty", "tech", "software", "saas", "home", "furniture"] },
  { key: "small-business-saturday", title: "Small Business Saturday", category: "shopping", regions: ["US", "GB"], rule: { kind: "nth-weekday", month: 11, weekday: 4, n: 4, offsetDays: 2 }, leadDays: 10, summary: "Shopping local and supporting independent businesses.", businessCategories: [] },
  { key: "cyber-monday", title: "Cyber Monday", category: "shopping", regions: ["GLOBAL", "US", "GB", "CA", "AU"], rule: { kind: "nth-weekday", month: 11, weekday: 4, n: 4, offsetDays: 4 }, leadDays: 14, summary: "Online shopping day after Black Friday weekend.", businessCategories: ["e-commerce", "ecommerce", "online", "tech", "software", "saas", "retail"] },
  { key: "giving-tuesday", title: "Giving Tuesday", category: "awareness", regions: ["GLOBAL", "US"], rule: { kind: "nth-weekday", month: 11, weekday: 4, n: 4, offsetDays: 5 }, leadDays: 7, summary: "A global day of generosity and giving back.", businessCategories: [] },
  { key: "hanukkah", title: "Hanukkah", category: "festival", regions: ["US", "GB", "CA", "AU"], rule: { kind: "table", dates: { 2026: "2026-12-04", 2027: "2027-12-24" } }, leadDays: 14, summary: "The festival of lights (begins at sundown): candles, food and gifting.", businessCategories: GIFTING },
  { key: "festive-gifting", title: "Festive gifting season", category: "season", regions: ["GLOBAL"], rule: { kind: "range", from: [12, 1], to: [12, 24] }, leadDays: 14, summary: "Gift guides, wrapping, hosting and end-of-year treats.", businessCategories: GIFTING },
  { key: "christmas", title: "Christmas", category: "festival", regions: ["GLOBAL"], rule: { kind: "fixed", month: 12, day: 25 }, leadDays: 28, summary: "Gifting, décor, hosting and festive food.", businessCategories: GIFTING.concat(HOME) },
  { key: "boxing-day", title: "Boxing Day", category: "shopping", regions: ["GB", "CA", "AU"], rule: { kind: "fixed", month: 12, day: 26 }, leadDays: 7, summary: "Post-Christmas shopping and relaxing.", businessCategories: ["retail", "shop", "fashion", "home", "tech"] },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

function nthWeekday(year: number, month: number, weekday: number, n: number) {
  const first = utc(year, month, 1);
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return utc(year, month, 1 + offset + (n - 1) * 7);
}

export type EventOccurrence = { event: CalendarEvent; start: string; end: string; year: number };

/** Occurrence of an event in a given year (null if the year isn't in its table). */
export function occurrence(e: CalendarEvent, year: number): EventOccurrence | null {
  const r = e.rule;
  switch (r.kind) {
    case "fixed": {
      const d = iso(utc(year, r.month, r.day));
      return { event: e, start: d, end: d, year };
    }
    case "nth-weekday": {
      const d = nthWeekday(year, r.month, r.weekday, r.n);
      d.setUTCDate(d.getUTCDate() + (r.offsetDays ?? 0));
      return { event: e, start: iso(d), end: iso(d), year };
    }
    case "table": {
      const d = r.dates[year];
      return d ? { event: e, start: d, end: d, year } : null;
    }
    case "range": {
      const wraps = r.to[0] < r.from[0];
      return { event: e, start: iso(utc(year, r.from[0], r.from[1])), end: iso(utc(wraps ? year + 1 : year, r.to[0], r.to[1])), year };
    }
  }
}

/** Events active now or starting within `horizonDays`, sorted by start date. */
export function upcomingEvents(opts: { today?: Date; horizonDays?: number; region?: RegionCode | null } = {}): EventOccurrence[] {
  const today = opts.today ?? new Date();
  const todayIso = iso(today);
  const horizon = iso(new Date(today.getTime() + (opts.horizonDays ?? 90) * 86_400_000));
  const y = today.getUTCFullYear();
  const out: EventOccurrence[] = [];
  for (const e of CALENDAR) {
    if (opts.region && opts.region !== "GLOBAL" && !e.regions.includes(opts.region) && !e.regions.includes("GLOBAL")) continue;
    for (const year of [y - 1, y, y + 1]) {
      const o = occurrence(e, year);
      if (o && o.end >= todayIso && o.start <= horizon) out.push(o);
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** Whole days from today until the date (negative = past). */
export function daysUntil(dateIso: string, today = new Date()) {
  return Math.round((Date.parse(`${dateIso}T00:00:00Z`) - Date.parse(`${iso(today)}T00:00:00Z`)) / 86_400_000);
}

const TLD_REGION: [RegExp, RegionCode][] = [
  [/\.(in|co\.in)$/, "IN"],
  [/\.(uk|co\.uk)$/, "GB"],
  [/\.ca$/, "CA"],
  [/\.(au|com\.au)$/, "AU"],
  [/\.ae$/, "AE"],
  [/\.(sg|com\.sg)$/, "SG"],
  [/\.us$/, "US"],
];

/** Best-effort region from the website's domain; GLOBAL when unknown. */
export function regionFromWebsite(url: string | null | undefined): RegionCode {
  if (!url) return "GLOBAL";
  try {
    const host = new URL(url).hostname.toLowerCase();
    return TLD_REGION.find(([re]) => re.test(host))?.[1] ?? "GLOBAL";
  } catch {
    return "GLOBAL";
  }
}

export function isRegion(v: unknown): v is RegionCode {
  return REGIONS.some((r) => r.code === v);
}
