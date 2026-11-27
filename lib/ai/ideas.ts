import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { goalById } from "@/lib/goals";
import type { BrandProfile, ContentIdea } from "@/lib/schemas";
import { structured } from "./llm";

const IdeasSchema = z.object({
  ideas: z
    .array(
      z.object({
        title: z.string().describe("Specific post topic, max 70 characters"),
        hook: z.string().describe("Scroll-stopping first line, max 90 characters"),
        angle: z.string().describe("One sentence: what the post covers and why this audience cares"),
        pillar: z.enum(["Educate", "Product spotlight", "Social proof", "Behind the scenes", "Community", "Offer", "Inspiration"]),
        suggestedFormat: z.enum(["single", "carousel"]),
      }),
    )
    .describe("Exactly five ideas"),
});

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

export async function generateIdeas(profile: BrandProfile, avoid: string[] = [], user?: string, goal?: string | null): Promise<ContentIdea[]> {
  const res = await structured({
    schema: IdeasSchema,
    name: "content_ideas",
    system: `You are an Instagram content strategist for small and mid-sized businesses.
Create five post ideas that only this business could publish and that directly serve the brand's PRIMARY GOAL: reference their actual products, services, audience problems and voice.
${CONTENT_PRINCIPLES}
Rules: no generic filler ("Monday motivation", "tips for success"), no invented statistics, offers, prices or testimonials.
Titles must read like scroll-stopping post hooks, not blog headings or ads.
Mix pillars and formats (at least two carousels, at least two singles). Each idea must be clearly different from the others.`,
    input: `${brandBrief(profile, goal)}\n\n${avoid.length ? `Avoid repeating these previous ideas:\n- ${avoid.join("\n- ")}` : ""}`,
    tier: "fast",
    user,
  });
  return res.ideas.slice(0, 5).map((i) => ({ ...i, id: crypto.randomUUID() }));
}
