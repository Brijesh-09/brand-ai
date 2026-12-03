import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { goalById } from "@/lib/goals";
import type { BrandProfile, ContentIdea } from "@/lib/schemas";
import { patternById } from "@/lib/strategy/patterns";
import { playbookBrief } from "@/lib/strategy/playbooks";
import { pickRanked, scoreIdea, tokens } from "@/lib/strategy/rank";
import { patternCard, patternShortlist, scorePatterns } from "@/lib/strategy/select";
import { REGIONS, regionFromWebsite, type RegionCode } from "@/lib/trends/calendar";
import { seasonalRefs, trendLine, type TrendRef } from "@/lib/trends/relevance";
import { structured } from "./llm";

/** Principles applied to every idea and concept, whatever the goal. */
export const CONTENT_PRINCIPLES = `What makes content perform (apply to everything):
- Value first: the post must be worth stopping for even if the viewer never buys. Teach, reveal, surprise or move them.
- Hook in the first 3-5 words of the headline. Specific beats clever; concrete beats abstract.
- One idea per post, told from the audience's point of view (their problem, desire or curiosity), not the brand's.
- Use the brand's real specifics (products, materials, process, places, audience situations) so it could not be posted by a competitor.
- Don't imply specific past projects, clients, addresses or neighbourhoods unless they appear in the brand brief. Frame scenarios as the audience's situation ("If your 2BHK feels cramped…"), not as invented case studies.
- Never read like an ad: no "Book now", "Shop today", "Visit our website", "Limited time", "Contact us", no discount talk unless provided.
- Avoid AI clichés and their variants: "Elevate/Elevating/Elevated", "Unlock", "Discover the art of", "Transform/Transforming your", "Redefine", "Timeless elegance", "In today's world", "Look no further", "game-changer", "seamless".`;

export function brandBrief(p: BrandProfile, goal?: string | null) {
  const g = goalById(goal);
  return [
    `PRIMARY GOAL: ${g.label}. ${g.strategy}`,
    `Business: ${p.businessName} — ${p.tagline}`,
    `What they do: ${p.description}`,
    `Industry: ${p.industry}`,
    `Products/services: ${p.products.join("; ")}`,
    `Audience: ${p.targetAudience}`,
    `Positioning: ${p.positioning}`,
    `Customer problems & interests: ${p.customerProblems.join("; ")}`,
    `Personality: ${p.personality.join(", ")}`,
    `Voice: ${p.voice}`,
    `Visual style: ${p.visualStyle}`,
    `Imagery style: ${p.imageryStyle}`,
    p.website ? `Website: ${p.website}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** One idea candidate as returned by the strategist model. Shared by ideas and trend picks. */
export const IdeaCandidateSchema = z.object({
  patternId: z.string().describe("Id of the content pattern used, from the PATTERNS list"),
  title: z.string().describe("Specific post topic in the brand's world, max 70 characters"),
  hook: z.string().describe("Scroll-stopping first line, max 90 characters"),
  angle: z.string().describe("One or two sentences: what the post covers, the story structure, and why this audience cares"),
  objective: z.string().describe("The marketing objective in one short line, tied to the brand's goal (e.g. 'Earn saves from first-time buyers comparing finishes')"),
  suggestedFormat: z.enum(["single", "carousel", "story", "reel"]),
  visual: z.string().describe("Visual direction in one sentence: imagery, composition and mood"),
  cta: z.string().describe("The soft next step for the caption only (never on the design), max 80 characters"),
  why: z.string().describe("Why this is relevant for this business now, one sentence, max 160 characters"),
  trendRef: z.string().nullable().describe("Reference (e.g. S1, T2) of the trend this idea is built around, or null for evergreen"),
  brandRelevance: z.number().int().min(1).max(5).describe("Honest 1-5 rating of how specific and relevant this is to THIS business"),
});
export type IdeaCandidate = z.infer<typeof IdeaCandidateSchema>;

const IdeasSchema = z.object({ ideas: z.array(IdeaCandidateSchema).describe("Eight candidate ideas") });

/** Turn a model candidate into a stored idea (pattern + trend resolved, scored later). */
export function candidateToIdea(c: IdeaCandidate, goal: string | null, trends: TrendRef[], fallbackPattern: string): ContentIdea {
  const pattern = patternById(c.patternId) ?? patternById(fallbackPattern)!;
  const t = c.trendRef ? trends.find((x) => x.ref === c.trendRef) : undefined;
  return {
    id: crypto.randomUUID(),
    title: c.title.slice(0, 90),
    hook: c.hook.slice(0, 120),
    angle: c.angle,
    pillar: PATTERN_CATEGORY_LABELS[pattern.category],
    suggestedFormat: c.suggestedFormat,
    goal: goalById(goal).id,
    objective: c.objective,
    visual: c.visual,
    cta: c.cta,
    why: c.why,
    patternId: pattern.id,
    patternName: pattern.name,
    trend: t ? { id: t.id, kind: t.kind, title: t.title, date: t.date, sourceName: t.sourceName, sourceUrl: t.sourceUrl } : null,
  };
}

export const PATTERN_CATEGORY_LABELS: Record<string, string> = {
  educational: "Educational",
  storytelling: "Storytelling",
  promotion: "Product spotlight",
  comparison: "Comparison",
  curiosity: "Curiosity",
  "problem-solution": "Problem → solution",
  "social-proof": "Proof",
  "behind-the-scenes": "Behind the scenes",
  engagement: "Engagement",
  seasonal: "Seasonal",
};

export const STRATEGIST_RULES = `You are a senior Instagram strategist for small and mid-sized businesses. You think like a strategist, not a content generator: every idea serves the brand's PRIMARY GOAL, uses a proven content pattern adapted to this business, and could only be published by this business.
${CONTENT_PRINCIPLES}
Rules:
- Adapt the pattern's hook structure and story to the brand's real products, services, audience problems and voice. Fill placeholders with brand specifics, never generic ones.
- Never invent statistics, trend numbers, discounts, offers, prices, testimonials, clients, awards or achievements. Only use facts from the brand brief.
- A trend may only be referenced when it is listed, and only by what is stated about it. Connect it to the business genuinely or not at all; never exploit tragedies, politics, accidents or celebrity gossip.
- The cta is a caption-only soft next step that fits the goal; the design itself never carries a button or CTA.
- brandRelevance must be honest: generic ideas get 1-2.`;

export type IdeaOptions = {
  region?: RegionCode;
  /** Pattern ids used in recent ideas/generations (penalised for variety). */
  recentPatterns?: string[];
  /** Generate ideas using this pattern only. */
  focusPatternId?: string | null;
  /** Verified live trends / news to consider (seasonal events are added automatically). */
  trends?: TrendRef[];
  /** Build every idea around this trend or event. */
  focusTrend?: TrendRef | null;
  count?: number;
};

/**
 * Generate ranked, goal-based ideas: deterministic pattern shortlist + seasonal context → one
 * Gemini call for 8 candidates → deterministic scoring (relevance, goal fit, timeliness,
 * originality) → the best `count` with variety.
 */
export async function generateIdeas(profile: BrandProfile, avoid: string[] = [], user?: string, goal?: string | null, opts: IdeaOptions = {}): Promise<ContentIdea[]> {
  const region = opts.region ?? regionFromWebsite(profile.website);
  const focus = patternById(opts.focusPatternId);
  const focusTrend = opts.focusTrend ? { ...opts.focusTrend, ref: "F1" } : null;
  const seasonal = focusTrend ? [] : seasonalRefs(profile, region, 4);
  const trends = focusTrend ? [focusTrend] : [...seasonal, ...(opts.trends ?? []).map((t, i) => ({ ...t, ref: `T${i + 1}` }))];
  const shortlist = focus ? [{ pattern: focus, score: 0, why: [] }] : patternShortlist(scorePatterns({ profile, goal: goal ?? null, recentPatterns: opts.recentPatterns, timely: trends.length > 0 }), 12);
  const count = opts.count ?? 5;

  const res = await structured({
    schema: IdeasSchema,
    name: "content_ideas",
    system: `${STRATEGIST_RULES}

Create 8 candidate ideas. ${focus ? `Every idea must use the pattern "${focus.name}" with genuinely different topics.` : "Use at least 6 different patterns and mix formats (include reels, carousels and single posts; stories optional)."} Pick the format that best fits each idea and the goal (see the goal playbook). ${focusTrend ? `Build every idea around ${focusTrend.ref} ("${focusTrend.title}") with trendRef "${focusTrend.ref}", each from a different angle and pattern.` : trends.length ? "Tie 1-2 ideas to a listed trend or seasonal moment only when the connection is natural; the rest are evergreen." : ""}

${playbookBrief(goal)}

PATTERNS (pick by id):
${shortlist.map((s) => patternCard(s.pattern)).join("\n")}`,
    input: `${brandBrief(profile, goal)}
Region: ${REGIONS.find((r) => r.code === region)?.label ?? "Global"}
Today: ${new Date().toISOString().slice(0, 10)}
${trends.length ? `\nTRENDS AND MOMENTS (optional):\n${trends.map((t) => trendLine(t)).join("\n")}` : ""}
${avoid.length ? `\nAlready suggested or created before (do not repeat these topics or hooks):\n- ${avoid.slice(0, 40).join("\n- ")}` : ""}`,
    tier: "fast",
    user,
  });

  const history = avoid.map((a) => tokens(a));
  const ideas = res.ideas.map((c) => {
    const idea = candidateToIdea(c, goal ?? null, trends, shortlist[0].pattern.id);
    const lead = trends.find((t) => t.id === idea.trend?.id)?.leadDays;
    idea.score = scoreIdea(idea, { goal: goal ?? null, relevance: c.brandRelevance, history, leadDays: lead });
    return idea;
  });
  return pickRanked(ideas, count, { requireFormats: focus || focusTrend ? [] : ["reel", "carousel", "single"] });
}
