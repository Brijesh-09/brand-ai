import "server-only";
import { z } from "zod";
import { config } from "@/lib/config";
import { ConceptDirectionSchema, LAYOUTS, type BrandProfile, type ConceptDirection, type ContentFormat, type LayoutFamily } from "@/lib/schemas";
import { goalById } from "@/lib/goals";
import { brandBrief, CONTENT_PRINCIPLES } from "./ideas";
import { structured } from "./llm";

const LAYOUT_GUIDE = `Layout families (each concept MUST use a different one):
- immersive: full-bleed photo with a dark gradient scrim, large headline over the lower third. Best for emotional or aspirational stories. Image prompt must leave calm negative space in the lower third.
- split: photo fills the top ~58%, a solid brand-color panel holds the headline below. Best for product or service spotlights.
- editorial: magazine style. Large typographic headline at the top on a light/brand background, photo in a rounded frame lower down. Best for education, opinions, guides.
- bold: typography-first. Solid brand color, oversized headline, graphic shapes, a small circular photo accent. Best for statements, myths vs facts, stats, quotes.
- card: soft brand gradient background with a centered floating card (photo on top, text below). Best for tips, checklists, announcements.`;

const COPY_RULES = `Copy rules (text is typeset by our renderer, never inside the image):
- headline: max 9 words (max 60 characters). Punchy and specific to this business. No hashtags or emojis.
- kicker: optional tiny label above the headline, max 3 words (e.g. "New in", "Myth vs fact"), or null.
- body: optional supporting line, max 22 words (max 140 characters), or null.
- bullets: for "list" slides only, 3-4 items, each max 6 words; otherwise null.
- stat: for "stat" slides only, a short number or figure that is TRUE and taken from the brand facts provided (e.g. "24/7", "3 steps"); never invent statistics. Otherwise null.
- useImage: whether this slide shows a generated photo.
- The design itself NEVER contains a call to action or button text (no "Book a consultation", "Shop now", "Learn more", "Read the blog", "Visit our website"). It must feel like content people want to save or share, not an ad.
- cta: always null.
- caption: 60-160 words in the brand voice. First line is a scroll-stopping hook (different from the headline), then deliver real value or story in short paragraphs. Emojis only if the voice suits it.
- hashtags: 8-15 relevant hashtags, mixing niche, industry and location/community tags when known. Include the leading #.
- Never invent prices, discounts, awards, testimonials, or facts not present in the brand brief.`;

const IMAGE_RULES = `Image prompt rules:
- Describe a photo or illustration that matches the brand imagery style and the slide's message: subject, setting, lighting, lens/composition, mood, and colors that harmonise with the brand palette.
- Absolutely no text, letters, numbers, logos, watermarks, signage, UI screens or captions in the image.
- No real people's identities or celebrity likenesses. People are fine as generic models.
- Mention where negative space should be, according to the layout.`;

function formatRules(format: ContentFormat, imagesPerConcept: number) {
  if (format === "story") {
    return `Format: Instagram STORY (vertical 9:16, 1080x1920), seen full-screen for about 5 seconds between friends' stories. Each concept has exactly 1 slide with role "cover" and useImage true. imagePrompts has exactly 1 VERTICAL (portrait) prompt.
Stories are more personal and immediate than feed posts: a single bold thought, a quick tip, a behind-the-scenes moment, a this-or-that, or a question that invites a reply. Headline max 8 words; body max 16 words or null. Copy must be readable in 2 seconds.`;
  }
  if (format === "reel") {
    const n = config.limits.reelScenes;
    return `Format: Instagram REEL (vertical 9:16 video, about ${n * 3} seconds). Each concept has exactly ${n} slides, each slide is one SCENE of about 3 seconds, every scene has useImage true, and imagePrompts has exactly ${n} VERTICAL prompts (one per scene, in order) that feel like consecutive shots of one short film: consistent subject, light and color grade, with varied framing (wide, detail, close-up) and a sense of motion.
Scene 1 (role "cover") is the hook and must stop the scroll within the first second: max 6 words, body null. Middle scenes (role "point") each carry one beat of the story in max 8 words, optional body max 12 words. The last scene (role "cta") lands the payoff or takeaway in max 8 words, no sales pitch, no button text.
On-screen text appears over moving footage, so keep it short and punchy. No bullets or stats in reels.`;
  }
  if (format === "single") {
    return `Format: single Instagram post (1080x1350). Each concept has exactly 1 slide with role "cover" and useImage true (except the "bold" layout, where useImage may be true for a small circular accent). imagePrompts has exactly 1 prompt.`;
  }
  return `Format: Instagram carousel with exactly 5 slides (1080x1350 each) that tell one coherent story:
slide 1 role "cover" (a hook that makes people swipe, useImage true), slides 2-4 deliver the substance (roles from "point", "list", "stat", "quote"; vary them; each slide earns the next swipe), slide 5 role "cta" used as the payoff slide: restate the single most useful takeaway as a memorable, specific line (or a sharp question to the reader) that makes people save or share. It must not be a brand slogan or generic praise ("exceptional craftsmanship", "timeless elegance"), no sales pitch and no button text.
Use images on at most ${imagesPerConcept} slides per concept (always including slide 1). imagePrompts must contain exactly one prompt per slide with useImage true, in slide order.
All five slides share the concept's layout, tone and visual system so the carousel feels consistent.`;
}

export type DirectionRequest = {
  profile: BrandProfile;
  topic: string;
  angle?: string | null;
  format: ContentFormat;
  count: number;
  avoid?: { name: string; layout: LayoutFamily; direction: string }[];
  goal?: string | null;
  user?: string;
};

const DirectionsSchema = z.object({ concepts: z.array(ConceptDirectionSchema) });

export async function createDirections(req: DirectionRequest): Promise<ConceptDirection[]> {
  const imagesPerConcept = config.limits.carouselImagesPerConcept;
  const avoidText = req.avoid?.length
    ? `\nThe user already has these concepts; the new one must be clearly different in layout, storytelling and imagery:\n${req.avoid.map((a) => `- "${a.name}" (${a.layout}): ${a.direction}`).join("\n")}`
    : "";

  const res = await structured({
    schema: DirectionsSchema,
    name: "creative_concepts",
    system: `You are an award-winning social media art director and copywriter.
You create ${req.count} genuinely distinct Instagram creative concept(s) for a brand. Distinct means a different creative direction, different composition (layout family), different storytelling approach (e.g. problem/solution, story, how-to, myth-busting, behind-the-scenes, testimonial-style without fake quotes) and different imagery. Different background colors alone do NOT count.
Stay true to the brand: its voice, personality, colors and imagery style. Make it look and sound like the brand made it.
Every concept must serve the brand's PRIMARY GOAL (given in the brief) through a different strategy, and must stand out in a crowded feed: no generic stock-feeling ideas.
Each concept must use a different hook formula, for example: a contrarian claim, a specific number or list, a question the audience is asking, a before/after or side-by-side, myth vs fact, a POV or mini-story, or a behind-the-scenes reveal.

${CONTENT_PRINCIPLES}

${LAYOUT_GUIDE}

${formatRules(req.format, imagesPerConcept)}

Tone controls the palette of the layout: "brand" uses the primary color as the dominant surface, "light" uses the brand background/light tint, "dark" uses a deep version of the brand colors. Vary tone across concepts too.

${COPY_RULES}
- ${goalById(req.goal).captionEnding}

${IMAGE_RULES}`,
    input: `${brandBrief(req.profile, req.goal)}

Post topic: ${req.topic}${req.angle ? `\nAngle: ${req.angle}` : ""}
Number of concepts: ${req.count}${avoidText}`,
    effort: "low",
    user: req.user,
  });

  const distinct = enforceDistinct(res.concepts.slice(0, req.count), req.format, req.avoid?.map((a) => a.layout) ?? []);
  return distinct.map((c) => dropUnsupportedStats(c, req.profile, req.topic));
}

/**
 * Stats must come from the brand facts. A figure the model can't source (e.g. "100%", "3x")
 * is removed and the slide becomes a normal point, so we never publish invented numbers.
 */
export function dropUnsupportedStats<T extends ConceptDirection>(c: T, profile: BrandProfile, topic: string): T {
  const facts = `${JSON.stringify(profile)} ${topic}`.toLowerCase();
  const slides = c.slides.map((s) => {
    if (s.role !== "stat" && !s.stat) return s;
    const stat = (s.stat ?? "").trim();
    // Small counts that describe the post's own structure ("4 steps", "3") are fine.
    const structural = /^\d{1,2}(\s+(steps?|ways?|rules?|tips?|signs?|things|mistakes|ideas|questions))?$/i.test(stat);
    const numbers = stat.match(/\d+(?:[.,]\d+)?/g) ?? [];
    const sourced = numbers.length > 0 && numbers.every((n) => facts.includes(n.toLowerCase()));
    if (stat && (structural || sourced)) return s;
    return { ...s, role: s.role === "stat" ? ("point" as const) : s.role, stat: null };
  });
  return { ...c, slides };
}

/** Make sure concepts use different layouts and the slide structure matches the format. */
function enforceDistinct(concepts: ConceptDirection[], format: ContentFormat, taken: LayoutFamily[]): ConceptDirection[] {
  const used = new Set<LayoutFamily>(taken);
  const tones: ConceptDirection["tone"][] = ["brand", "light", "dark"];
  return concepts.map((c, i) => {
    let layout = c.layout;
    if (used.has(layout)) layout = LAYOUTS.find((l) => !used.has(l)) ?? layout;
    used.add(layout);

    let slides = c.slides;
    if (format === "reel") {
      const n = config.limits.reelScenes;
      slides = slides.slice(0, n);
      while (slides.length < n) slides.push({ role: "point", kicker: null, headline: c.name, body: null, bullets: null, stat: null, useImage: true });
      slides = slides.map((s, j) => ({ ...s, role: j === 0 ? "cover" : j === n - 1 ? "cta" : "point", useImage: true, bullets: null, stat: null, body: j === 0 ? null : s.body }));
    } else if (format === "single" || format === "story") {
      slides = [{ ...(slides[0] ?? { kicker: null, body: null, bullets: null, stat: null }), role: "cover", useImage: true, headline: slides[0]?.headline ?? c.name }];
    } else {
      slides = slides.slice(0, 5);
      while (slides.length < 5) {
        slides.push({ role: slides.length === 4 ? "cta" : "point", kicker: null, headline: c.cta ?? c.name, body: null, bullets: null, stat: null, useImage: false });
      }
      slides[0] = { ...slides[0], role: "cover", useImage: true };
      slides[4] = { ...slides[4], role: "cta" };
      // Respect the image budget.
      let budget = config.limits.carouselImagesPerConcept;
      slides = slides.map((s) => {
        if (s.useImage && budget > 0) {
          budget--;
          return s;
        }
        return { ...s, useImage: false };
      });
    }
    const imageCount = slides.filter((s) => s.useImage).length;
    const prompts = c.imagePrompts.slice(0, imageCount);
    while (prompts.length < imageCount) prompts.push(prompts[0] ?? `${c.direction}. Brand-appropriate photography, no text.`);

    const hashtags = Array.from(
      new Set(
        c.hashtags
          .map((h) => `#${h.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}`)
          .filter((h) => h.length > 2),
      ),
    ).slice(0, 15);

    // Designs never carry a call to action (see COPY_RULES).
    return { ...c, layout, tone: c.tone ?? tones[i % 3], slides, imagePrompts: prompts, hashtags, cta: null };
  });
}

const ProofSchema = z.object({
  concepts: z.array(
    z.object({
      slides: z.array(
        z.object({
          kicker: z.string().nullable(),
          headline: z.string(),
          body: z.string().nullable(),
          bullets: z.array(z.string()).nullable(),
          stat: z.string().nullable(),
        }),
      ),
      caption: z.string(),
      cta: z.string().nullable(),
      notes: z.array(z.string()).describe("Short notes on what was corrected; empty if nothing"),
      claims: z.array(z.string()).describe("Unsupported business claims you removed or softened (e.g. invented awards, numbers, guarantees); empty if none"),
    }),
  ),
});

/**
 * Proofreading + claim check in one call: fixes spelling/grammar/brand name, and removes or
 * softens business claims that the brand facts don't support. Returns notes per concept.
 */
export async function proofread<T extends ConceptDirection>(directions: T[], profile: BrandProfile, user?: string, verifiedContext?: string | null): Promise<{ direction: T; notes: string[]; changed: boolean; claims: string[]; checked: boolean }[]> {
  const payload = directions.map((d) => ({
    slides: d.slides.map((s) => ({ kicker: s.kicker, headline: s.headline, body: s.body, bullets: s.bullets, stat: s.stat })),
    caption: d.caption,
    cta: d.cta,
  }));
  try {
    const budget = config.text.proofreadBudgetMs;
    const res = await Promise.race([
      structured({
        schema: ProofSchema,
        name: "proofread",
        system: `You are a meticulous proofreader and fact checker for a brand's social posts.
1. Fix spelling, grammar, punctuation and capitalisation mistakes, and make sure the brand name is spelled exactly "${profile.businessName}".
2. Check every business claim against the BRAND FACTS. If copy states something not supported by them (awards, years in business, numbers, prices, guarantees, client names, locations, certifications, superlatives like "the best in Mumbai"), rewrite that phrase to a truthful, softer version and list it in "claims". Opinions, tips and general industry knowledge are fine.${verifiedContext ? `
3. The post may reference the VERIFIED CONTEXT, but only by what it states. If copy attributes details to it that it does not state (what a report, forecast, event or trend says, any numbers or findings), soften it to a truthful phrasing and list it in "claims".` : ""}
Otherwise keep the meaning, length, structure and style identical. Do not add or remove slides, items or emojis. Keep null values null. Return the same number of concepts and slides.`,
        input: `BRAND FACTS:\n${brandBrief(profile)}${verifiedContext ? `\n\nVERIFIED CONTEXT:\n${verifiedContext}` : ""}\n\nCOPY:\n${JSON.stringify({ concepts: payload })}`,
        tier: "fast",
        user,
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`proofreading exceeded ${budget}ms`)), budget).unref();
      }),
    ]);
    return directions.map((d, i) => {
      const fixed = res.concepts[i];
      if (!fixed || fixed.slides.length !== d.slides.length) return { direction: d, notes: [] as string[], changed: false, claims: [] as string[], checked: false };
      const slides = d.slides.map((s, j) => ({
        ...s,
        kicker: fixed.slides[j].kicker,
        headline: fixed.slides[j].headline || s.headline,
        body: fixed.slides[j].body,
        bullets: s.bullets && fixed.slides[j].bullets?.length === s.bullets.length ? fixed.slides[j].bullets : s.bullets,
        stat: fixed.slides[j].stat,
      }));
      const changed = JSON.stringify(slides) !== JSON.stringify(d.slides) || fixed.caption !== d.caption;
      return { direction: { ...d, slides, caption: fixed.caption || d.caption, cta: fixed.cta }, notes: fixed.notes.slice(0, 6), changed, claims: fixed.claims.slice(0, 6), checked: true };
    });
  } catch (err) {
    console.warn("[proofread] skipped", err);
    return directions.map((d) => ({ direction: d, notes: ["Proofreading pass unavailable"], changed: false, claims: [], checked: false }));
  }
}
