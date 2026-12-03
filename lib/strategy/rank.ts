import { goalById } from "@/lib/goals";
import type { ContentFormat, ContentIdea, IdeaScore } from "@/lib/schemas";
import { daysUntil } from "@/lib/trends/calendar";
import { patternById } from "./patterns";
import { playbookFor } from "./playbooks";

const STOP = new Set("a an the and or of to for in on with your you our we is are it this that how why what who when from at by be as not no".split(" "));

export function tokens(s: string) {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

export function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

/** 0..1: how well the pattern and format serve the goal (from the goal playbook). */
export function goalFit(goal: string | null, patternId: string | undefined, format: ContentFormat) {
  const g = goalById(goal).id;
  const p = patternById(patternId);
  const gi = p ? p.goals.indexOf(g) : -1;
  const patternScore = gi === 0 ? 1 : gi === 1 ? 0.8 : gi >= 2 ? 0.6 : p ? 0.25 : 0.4;
  const fi = playbookFor(goal).formats.findIndex((f) => f.format === format);
  const formatScore = fi < 0 ? 0.5 : 1 - fi * 0.12;
  const formatOk = p ? p.formats.includes(format) : true;
  return (0.7 * patternScore + 0.3 * formatScore) * (formatOk ? 1 : 0.8);
}

/** 0..1: how timely an idea is. Evergreen ideas get a neutral baseline. */
export function timeliness(trend: ContentIdea["trend"] | null | undefined, leadDays = 21, today = new Date()) {
  if (!trend) return 0.35;
  if (!trend.date) return 0.5;
  const d = daysUntil(trend.date, today);
  if (trend.kind === "seasonal") {
    if (d < 0) return 0.55; // already running (season ranges)
    if (d <= leadDays) return 1 - (d / leadDays) * 0.3;
    return Math.max(0.2, 0.7 - (d - leadDays) / 90);
  }
  const age = -d; // live/news dates are publish dates
  return age <= 1 ? 1 : age <= 3 ? 0.85 : age <= 7 ? 0.6 : 0.35;
}

/** 0..1: distance from everything generated or suggested before. */
export function originality(idea: Pick<ContentIdea, "title" | "hook">, history: Set<string>[]) {
  const t = tokens(`${idea.title} ${idea.hook}`);
  let max = 0;
  for (const h of history) max = Math.max(max, similarity(t, h));
  return Math.max(0, 1 - max * 1.6);
}

export function scoreIdea(
  idea: ContentIdea,
  opts: { goal: string | null; relevance: number; history: Set<string>[]; leadDays?: number },
): IdeaScore {
  const relevance = Math.min(1, Math.max(0, opts.relevance / 5));
  const goal = goalFit(opts.goal, idea.patternId, idea.suggestedFormat);
  const time = timeliness(idea.trend, opts.leadDays);
  const orig = originality(idea, opts.history);
  const total = 0.35 * relevance + 0.3 * goal + 0.15 * time + 0.2 * orig;
  const r = (n: number) => Math.round(n * 100) / 100;
  return { total: r(total), relevance: r(relevance), goal: r(goal), timeliness: r(time), originality: r(orig) };
}

/**
 * Pick the best `n` ideas with variety: no near-duplicates, at most two per pattern category,
 * and (when available) at least one reel, one carousel and one single post.
 */
export function pickRanked(ideas: ContentIdea[], n: number, opts: { requireFormats?: ContentFormat[] } = {}): ContentIdea[] {
  const sorted = [...ideas].sort((a, b) => (b.score?.total ?? 0) - (a.score?.total ?? 0));
  const out: ContentIdea[] = [];
  const cats = new Map<string, number>();
  const accept = (i: ContentIdea) => {
    const t = tokens(`${i.title} ${i.hook}`);
    if (out.some((o) => similarity(t, tokens(`${o.title} ${o.hook}`)) > 0.45)) return false;
    if ((cats.get(i.pillar) ?? 0) >= 2) return false;
    out.push(i);
    cats.set(i.pillar, (cats.get(i.pillar) ?? 0) + 1);
    return true;
  };
  for (const f of opts.requireFormats ?? []) {
    const best = sorted.find((i) => i.suggestedFormat === f && !out.includes(i));
    if (best && out.length < n) accept(best);
  }
  for (const i of sorted) {
    if (out.length >= n) break;
    if (!out.includes(i)) accept(i);
  }
  for (const i of sorted) {
    if (out.length >= n) break;
    if (!out.includes(i)) out.push(i);
  }
  return out.sort((a, b) => (b.score?.total ?? 0) - (a.score?.total ?? 0));
}
