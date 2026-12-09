import { CALENDAR, occurrence } from "../calendar";
import type { TrendInput, TrendSource } from "./types";

/** The curated seasonal calendar, materialised for this year and next. */
export const calendarSource: TrendSource = {
  id: "calendar",
  kind: "seasonal",
  ttlMs: 7 * 86_400_000,
  enabled: () => true,
  async fetch() {
    const y = new Date().getUTCFullYear();
    const out: TrendInput[] = [];
    for (const e of CALENDAR) {
      for (const year of [y - 1, y, y + 1]) {
        const o = occurrence(e, year);
        if (!o) continue;
        out.push({
          externalId: `${e.key}:${o.start}`,
          kind: "seasonal",
          title: e.title,
          summary: e.summary,
          category: e.category,
          sourceName: "PhiCanvas seasonal calendar",
          regions: e.regions,
          startsOn: o.start,
          endsOn: o.end,
          businessCategories: e.businessCategories,
          relevance: e.category === "awareness" ? 0.4 : 0.6,
          approximate: !!e.approximate,
          meta: { key: e.key, leadDays: e.leadDays },
        });
      }
    }
    return out;
  },
};
