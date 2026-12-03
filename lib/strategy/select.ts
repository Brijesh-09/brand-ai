import { goalById } from "@/lib/goals";
import type { BrandProfile, ContentFormat } from "@/lib/schemas";
import { PATTERNS, type ContentPattern } from "./patterns";

export function brandText(p: BrandProfile) {
  return [p.industry, p.description, p.tagline, p.positioning, ...p.products].join(" ").toLowerCase();
}

/** Brand facts contain real proof (numbers, years, awards, certifications) a social-proof post could cite. */
export function hasProofFacts(p: BrandProfile) {
  const text = [p.description, p.tagline, p.positioning, ...p.products].join(" ");
  return /\b\d{2,}\b|\byears?\b|award|certified|certification|accredited|featured in|rated/i.test(text);
}

export type ScoredPattern = { pattern: ContentPattern; score: number; why: string[] };

/**
 * Deterministic pattern scoring: goal fit, industry fit, format fit, proof availability,
 * timeliness, and a penalty for patterns used recently. Cheap, so the LLM only sees a shortlist.
 */
export function scorePatterns(opts: {
  profile: BrandProfile;
  goal: string | null;
  format?: ContentFormat | null;
  recentPatterns?: string[];
  timely?: boolean;
}): ScoredPattern[] {
  const goal = goalById(opts.goal).id;
  const text = brandText(opts.profile);
  const proof = hasProofFacts(opts.profile);
  const recent = opts.recentPatterns ?? [];
  return PATTERNS.map((pattern) => {
    let score = 0;
    const why: string[] = [];
    const gi = pattern.goals.indexOf(goal);
    if (gi >= 0) {
      score += 4 - gi;
      why.push(`fits "${goalById(goal).label}"`);
    }
    if (pattern.industries.length === 0) score += 1;
    else if (pattern.industries.some((k) => text.includes(k))) {
      score += 3;
      why.push("suits this industry");
    } else score -= 1.5;
    if (opts.format) score += pattern.formats.includes(opts.format) ? 1.5 : -3;
    if (pattern.needsProof && !proof) score -= 6;
    if (pattern.timely) score += opts.timely ? 2 : -1;
    const used = recent.indexOf(pattern.id);
    if (used >= 0) {
      score -= used < 5 ? 3 : 1.5;
      why.push("used recently");
    }
    return { pattern, score, why };
  }).sort((a, b) => b.score - a.score);
}

/** Top patterns with category variety (at most two per category). */
export function patternShortlist(scored: ScoredPattern[], n = 12): ScoredPattern[] {
  const out: ScoredPattern[] = [];
  const perCat = new Map<string, number>();
  for (const s of scored) {
    if (out.length >= n) break;
    const c = perCat.get(s.pattern.category) ?? 0;
    if (c >= 2) continue;
    perCat.set(s.pattern.category, c + 1);
    out.push(s);
  }
  return out;
}

export function patternCard(p: ContentPattern) {
  return `[${p.id}] ${p.name} (${p.category}) — ${p.summary} Formats: ${p.formats.join("/")}. Hooks: ${p.hooks.join(" | ")}. Story: ${p.story}${p.needsProof ? " Only with real facts from the brief." : ""}`;
}
