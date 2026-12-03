import "server-only";
import { z } from "zod";
import { brandBrief, CONTENT_PRINCIPLES } from "@/lib/ai/ideas";
import { dropUnsupportedStats } from "@/lib/ai/concepts";
import { structured } from "@/lib/ai/llm";
import { config } from "@/lib/config";
import { goalById } from "@/lib/goals";
import type { BrandProfile, ContentFormat, ContentIdea, LayoutFamily, SlideCopy } from "@/lib/schemas";
import { strategyBrief } from "@/lib/strategy/brief";
import { patternById } from "@/lib/strategy/patterns";
import { DesignConceptSchema, type DesignConcept, type DesignDirection, type ImageDirective, type Scene } from "./spec";
import { THEMES, themeById } from "./themes";
import { VISUAL_STYLES, type CompositionId, type Surface, type Theme } from "./types";
import { effectiveRole, type UploadAsset } from "@/lib/uploads/types";

export type BrandPhoto = { index: number; path: string; width: number; height: number; description: string };
export type RecentDesign = { theme: string; composition: string };

// ---------------------------------------------------------------------------
// 1. Deterministic theme shortlist

export function scoreThemes(opts: { profile: BrandProfile; goal: string | null; format: ContentFormat; recent: RecentDesign[]; hasPhotos: boolean; patternId?: string | null }) {
  const pattern = patternById(opts.patternId);
  const p = opts.profile;
  const industryText = `${p.industry} ${p.description} ${p.products.join(" ")} ${p.positioning}`.toLowerCase();
  const traitText = `${p.personality.join(" ")} ${p.visualStyle} ${p.voice} ${p.imageryStyle} ${p.positioning}`.toLowerCase();
  const goal = goalById(opts.goal).id;
  return THEMES.filter((t) => t.formats.includes(opts.format))
    .map((t) => {
      let score = 0;
      const why: string[] = [];
      const ind = t.industries.filter((k) => industryText.includes(k));
      if (ind.length) {
        score += 3 + ind.length;
        why.push(`fits ${ind.slice(0, 2).join(", ")}`);
      }
      const tr = t.traits.filter((k) => traitText.includes(k));
      if (tr.length) {
        score += 2 * tr.length;
        why.push(`${tr.slice(0, 3).join("/")} personality`);
      }
      if (t.objectives.includes(goal)) {
        score += 3;
        why.push(`serves "${goalById(goal).label}"`);
      }
      if (t.imagery === "photo" && opts.hasPhotos) score += 1;
      // The content pattern's structure favours certain compositions (e.g. comparisons → split).
      if (pattern && (t.compositions[opts.format] ?? []).some((c) => pattern.compositions.includes(c))) {
        score += 1.5;
        why.push(`suits a ${pattern.name.toLowerCase()} layout`);
      }
      const recentUses = opts.recent.filter((r) => r.theme === t.id).length;
      score -= recentUses * 2.5;
      return { theme: t, score, why };
    })
    .sort((a, b) => b.score - a.score);
}

/** Top themes with variety: at least one photo-led and one type-led option. */
export function shortlist(scored: ReturnType<typeof scoreThemes>, n = 4) {
  const picked = scored.slice(0, n);
  const hasType = picked.some((s) => s.theme.imagery !== "photo");
  const hasPhoto = picked.some((s) => s.theme.imagery === "photo");
  const swapIn = (pred: (t: Theme) => boolean) => {
    const cand = scored.slice(n).find((s) => pred(s.theme));
    if (cand) picked[picked.length - 1] = cand;
  };
  if (!hasType) swapIn((t) => t.imagery !== "photo");
  if (!hasPhoto) swapIn((t) => t.imagery === "photo");
  return picked;
}

// ---------------------------------------------------------------------------
// 2. Creative director (Gemini, structured JSON)

function formatBrief(format: ContentFormat) {
  const scenes = config.limits.reelScenes;
  switch (format) {
    case "single":
      return "FORMAT: Instagram feed post, 1080x1350 (4:5), exactly 1 slide (role cover). It must work as a thumbnail in the grid and at full size.";
    case "carousel":
      return `FORMAT: Instagram carousel, 5 slides at 1080x1350. Slide 1 role cover (a hook that earns the swipe), slides 2-4 roles point/list/stat/quote (vary them, one idea each), slide 5 role cta as the payoff (key takeaway or a sharp question; never a sales pitch). At most ${config.limits.carouselImagesPerConcept} slides may use NEW generated images; other slides use brand photos or no image.`;
    case "story":
      return "FORMAT: Instagram story, 1080x1920 (9:16), exactly 1 slide (role cover). Seen full screen for ~5 seconds: one bold thought, readable in 2 seconds. Instagram covers the top 200px and bottom 250px.";
    case "reel":
      return `FORMAT: Instagram reel, 1080x1920 video, exactly ${scenes} scenes (slides). Scene 1 role cover is the hook (max 6 words, must land in the first second). Middle scenes role point carry one beat each (max 8 words + optional 12-word body). Last scene role cta lands the payoff. Every scene needs a visual unless the theme is type-led. Provide a timeline with one entry per scene choosing motion, text entrance and transition that suit the theme's personality.`;
  }
}

function themeCard(t: Theme, format: ContentFormat) {
  const slots = t.text.map((s) => `${s.key} (max ${s.maxChars} chars${s.maxItems ? `, ${s.maxItems} items` : ""}): ${s.instructions}`).join("; ");
  const imgs = t.images.map((i) => `${i.key}: ${i.instructions}`).join("; ");
  return `- id "${t.id}" — ${t.name}: ${t.personality} ${t.description}
  compositions for this format (in order of fit): ${(t.compositions[format] ?? []).join(", ")}
  surfaces: ${t.style.surfaces.join(", ")} | imagery: ${t.imagery}
  text slots: ${slots}
  image slots: ${imgs}
  direction: ${t.direction}
  default motion: ${t.animation.imageMotions.join("/")}, text ${t.animation.textIn}, transition ${t.animation.transition}`;
}

const COMPOSITION_GUIDE = `Compositions:
fullbleed = photo fills the canvas, text over a protective scrim (emotional, aspirational).
split = photo on top, brand-color panel with text below (product/service spotlights).
editorial = headline first, framed photo below (education, opinion, guides).
poster = typography-first with a small circular photo accent (statements, stats, myths).
card = floating card with photo and text on a brand gradient (products, tips, announcements).
frame = gallery-style inset photograph with a refined caption (luxury, minimal).
duo = two overlapping frames: hero + detail (product showcase, craft, creative).
sidebar = text column beside a tall image or graphic panel (SaaS, structured insight).
stack = lesson layout: headline then numbered list, optional image strip (how-tos, checklists).
typeonly = typography is the visual, no photo (quotes, bold statements, SaaS insights).`;

export type DirectorRequest = {
  profile: BrandProfile;
  goal: string | null;
  topic: string;
  angle?: string | null;
  /** The selected idea and its strategy (pattern, objective, trend, CTA), when there is one. */
  idea?: ContentIdea | null;
  format: ContentFormat;
  count: number;
  recent: RecentDesign[];
  photos: BrandPhoto[];
  stockEnabled: boolean;
  /** The user's own images for this post, with the role they chose. */
  uploads?: UploadAsset[];
  /** Asset keys used in recent designs (brand photos marked "used recently"). */
  recentAssets?: Set<string>;
  avoid?: { name: string; theme?: string; composition?: string; direction: string }[];
  user?: string;
};

const DirectorSchema = z.object({ concepts: z.array(DesignConceptSchema) });

export async function directDesigns(req: DirectorRequest): Promise<{ concepts: DesignDirection[]; candidates: { id: string; score: number; why: string[] }[] }> {
  const scored = scoreThemes({ profile: req.profile, goal: req.goal, format: req.format, recent: req.recent, hasPhotos: req.photos.length > 0, patternId: req.idea?.patternId });
  const picks = shortlist(scored, 4);
  const goal = goalById(req.goal);

  const recentAssets = req.recentAssets ?? new Set<string>();
  const photoList = req.photos.length
    ? `BRAND PHOTOS (source "brand", by index): the business's own website photos. Use one only when it is genuinely the best visual for the idea, not by default. Full-bleed and split frames need large photos (~1000px+ long side for posts, ~1300px+ for 9:16):\n${req.photos.map((p) => `[${p.index}] ${p.width}x${p.height} ${p.width >= p.height ? "landscape" : "portrait"}: ${p.description}${recentAssets.has(`brand:${p.path}`) ? " (USED RECENTLY: avoid)" : ""}`).join("\n")}`
    : "BRAND PHOTOS: none available (do not use source \"brand\").";
  const uploads = req.uploads ?? [];
  const uploadList = uploads.length
    ? `USER UPLOADS for this post (source "upload", by index). The user wants these used: feature every non-style upload in every concept, shown faithfully (never describe changes to products, people or logos). Roles: subject = the main subject, shown whole; background = full backdrop behind the text; auto = you decide; style = reference only (never shown, it guides generated imagery):\n${uploads.map((u) => `[${u.index}] role ${u.role} (${effectiveRole(u)}): ${u.analysis?.description ?? "image"}${u.analysis ? `; ${u.analysis.kind}${u.analysis.hasPeople ? ", people" : ""}; style: ${u.analysis.styleNotes}` : ""}`).join("\n")}`
    : "";
  const video = req.format === "reel" && req.stockEnabled;
  const avoidText = req.avoid?.length
    ? `\nThe user already has these concepts; the new one must differ in theme or composition, story and imagery:\n${req.avoid.map((a) => `- "${a.name}" (${a.theme ?? "?"}/${a.composition ?? "?"}): ${a.direction}`).join("\n")}`
    : "";

  const res = await structured({
    schema: DirectorSchema,
    name: "design_concepts",
    effort: "low",
    user: req.user,
    system: `You are the creative director, senior graphic designer and social media strategist of a design studio. You design Instagram content that looks like it was made by a professional designer specifically for this business.

Before designing, consider the business, audience, brand personality, typography, colors, products/services and the marketing objective. Then for each of ${req.count} concept(s) choose: a design theme from the SHORTLIST, a composition allowed by that theme for this format, a surface, the visual hierarchy and copy for each slot, the imagery for each slide, and (reels) the scene timeline.

Rules:
- Each concept must be genuinely different: a different theme or composition, a different storytelling approach and different imagery. Do not reuse the same theme+composition twice.
- Respect each theme's slot character limits and instructions exactly. Shorter is better.
- Text, logos and graphics are rendered by our design engine; images must never contain text, logos, UI or signage.
- Visual style: give each concept a visualStyle (cinematic, minimalist, luxury, editorial, playful, futuristic, lifestyle, abstract, festive) that fits the idea, goal and brand personality; vary it across concepts.
- Imagery: choose the best source per slide for the idea, brand and goal; vary sources across concepts and never default to the website photos.
  - "upload": the user's own images (see USER UPLOADS) — always used when provided.
  - "brand": a website photo, only when it is clearly the best fit; at most one concept in this set may lean on website photos, and skip any marked USED RECENTLY.
  - "stock"${req.stockEnabled ? "" : " (not available: do not use)"}: real-world scenes, people, places, lifestyle moments.${video ? `\n  - "video": a stock video clip for a reel scene (real motion: hands at work, places, lifestyle, nature). Mix clips with stills.` : ""}
  - "generate": custom art-directed imagery (products in context, conceptual or styled scenes) — always give a full brief.
  - "abstract": a designed backdrop in brand colours (gradient, mesh, texture, shapes, bokeh, lines): great for quotes, bold statements, SaaS, insights, festive or type-led ideas, and for animated reel backgrounds. Costs nothing.
  - "none": typography-only slides. Type-led themes often need no imagery.
- Visual brief (generate, stock and video): subject (specific, from the brand's world), background, lighting, composition, mood, camera angle/lens, palette harmonising with the brand colours, and negativeSpace — exactly where the image must stay calm for the text in this composition (e.g. full-bleed: lower 45% calm). Keep every brief field short (a few words). For stock/video also give a 2-5 word stockQuery. Leave "prompt" null when you give a brief.
${req.format === "reel" ? "- Reels: every scene needs a DIFFERENT visual (never the same photo twice); mix sources (e.g. clip → generated still → abstract backdrop) and pick motions to match: cinematic for hero stills, parallax for layered/abstract scenes, pans for wide scenes.\n" : ""}
- Copy: hooks in the first words, specific to this business, no ad-speak, no CTAs or button text on the design (a soft next step belongs at the end of the caption). Never invent numbers, awards, prices, testimonials, clients or locations not in the brand facts.
- Caption 60-160 words in the brand voice, first line a hook. ${req.idea?.cta ? `End the caption with this soft next step, in the brand voice: ${req.idea.cta}.` : goal.captionEnding} Hashtags: 8-15 relevant ones with #.

${CONTENT_PRINCIPLES}

${COMPOSITION_GUIDE}

${formatBrief(req.format)}

SHORTLIST (chosen for this brand; first fits best):
${picks.map((p) => themeCard(p.theme, req.format)).join("\n")}`,
    input: `${brandBrief(req.profile, req.goal)}

${photoList}
${uploadList}

Post topic: ${req.topic}${req.angle ? `\nAngle: ${req.angle}` : ""}

${strategyBrief(req.idea, req.goal, req.format)}
Number of concepts: ${req.count}${avoidText}`,
  });

  const allowedThemes = picks.map((p) => p.theme.id);
  const taken = new Set<string>([...(req.avoid ?? []).map((a) => `${a.theme}/${a.composition}`), ...req.recent.slice(0, 2).map((r) => `${r.theme}/${r.composition}`)]);
  const themeUses = new Map<number, string>();
  const shared = { brandConcepts: 0 };
  const concepts = res.concepts.slice(0, req.count).map((c, i) => normalize(c, i, req, allowedThemes, taken, themeUses, shared));
  return { concepts, candidates: picks.map((p) => ({ id: p.theme.id, score: Math.round(p.score * 10) / 10, why: p.why })) };
}

// ---------------------------------------------------------------------------
// 3. Normalization: valid theme/composition, distinct concepts, format structure, imagery rules

const LEGACY_LAYOUT: Record<CompositionId, LayoutFamily> = {
  fullbleed: "immersive",
  split: "split",
  editorial: "editorial",
  poster: "bold",
  card: "card",
  frame: "editorial",
  duo: "card",
  sidebar: "split",
  stack: "editorial",
  typeonly: "bold",
};

function normalize(c: DesignConcept, i: number, req: DirectorRequest, allowedThemes: string[], taken: Set<string>, themeUses: Map<number, string>, shared: { brandConcepts: number }): DesignDirection {
  // Theme: must come from the shortlist; at most two concepts per theme in one request.
  const compsOf = (id: string) => themeById(id).compositions[req.format] ?? ["editorial"];
  const free = (id: string) => compsOf(id).filter((x) => !taken.has(`${id}/${x}`));
  const uses = (id: string) => [...themeUses.values()].filter((t) => t === id).length;
  let themeId = allowedThemes.includes(c.themeId) ? c.themeId : allowedThemes[i % allowedThemes.length];
  if (!free(themeId).length || uses(themeId) >= 2) {
    // Every layout of this theme is taken (or it's overused): move to the best shortlisted theme that still has a free layout.
    themeId = allowedThemes.find((t) => t !== themeId && free(t).length && uses(t) < 2) ?? themeId;
  }
  const theme = themeById(themeId);
  themeUses.set(i, theme.id);
  const comps = compsOf(theme.id);
  let composition: CompositionId = comps.includes(c.composition) ? c.composition : comps[0];
  // Distinct theme+composition across concepts (and vs. the user's other concepts).
  if (taken.has(`${theme.id}/${composition}`)) composition = comps.find((x) => !taken.has(`${theme.id}/${x}`)) ?? composition;
  taken.add(`${theme.id}/${composition}`);
  const surface: Surface = theme.style.surfaces.includes(c.surface) ? c.surface : theme.style.surfaces[0];

  // Slide structure per format.
  const n = req.format === "carousel" ? 5 : req.format === "reel" ? config.limits.reelScenes : 1;
  let slides = c.slides.slice(0, n);
  while (slides.length < n) slides.push({ role: "point", kicker: null, headline: c.name, body: null, bullets: null, stat: null, image: { source: "none", brandPhoto: null, upload: null, stockQuery: null, abstract: null, brief: null, prompt: null } });
  slides = slides.map((s, j) => {
    let role = s.role;
    if (j === 0) role = "cover";
    else if (j === n - 1 && n > 1) role = "cta";
    else if (req.format === "reel" || req.format === "single" || req.format === "story") role = "point";
    else if (role === "cover" || role === "cta") role = "point";
    const reel = req.format === "reel";
    return { ...s, role, bullets: reel ? null : s.bullets, stat: reel ? null : s.stat, body: reel && j === 0 ? null : s.body };
  });

  // Imagery rules.
  let generateBudget = req.format === "carousel" ? config.limits.carouselImagesPerConcept : n;
  const fallbackPrompt = (s: (typeof slides)[number]) => `${theme.images[0].instructions} Subject: ${s.headline}. ${req.profile.imageryStyle}`;
  const uploads = (req.uploads ?? []).filter((u) => u.role !== "style");
  const reel = req.format === "reel";
  // Only one concept per set may lean on website photos; the rest find other visuals.
  const brandAllowed = shared.brandConcepts === 0;
  const recentAssets = req.recentAssets ?? new Set<string>();
  const seen = new Set<string>();
  let slideImages: ImageDirective[] = slides.map((s, j) => {
    let img: ImageDirective = { ...s.image, upload: s.image.upload ?? null, abstract: s.image.abstract ?? null, brief: s.image.brief ?? null };
    const needsImage = (j === 0 && theme.imagery === "photo") || (reel && theme.imagery !== "type");
    const photo = img.brandPhoto !== null ? req.photos.find((p) => p.index === img.brandPhoto) : undefined;
    if (img.source === "brand" && (!photo || !brandAllowed)) img = { ...img, source: req.stockEnabled ? "stock" : "generate" };
    if (img.source === "brand" && photo && recentAssets.has(`brand:${photo.path}`)) {
      const fresh = req.photos.find((p) => !recentAssets.has(`brand:${p.path}`));
      img = fresh ? { ...img, brandPhoto: fresh.index } : { ...img, source: req.stockEnabled ? "stock" : "generate" };
    }
    if (img.source === "upload" && !uploads.some((u) => u.index === img.upload)) img = uploads.length ? { ...img, upload: uploads[j % uploads.length].index } : { ...img, source: "generate" };
    if (img.source === "video" && (!reel || !req.stockEnabled)) img = { ...img, source: req.stockEnabled ? "stock" : "generate" };
    if (img.source === "stock" && !req.stockEnabled) img = { ...img, source: "generate" };
    if (img.source === "none" && needsImage) img = { ...img, source: theme.imagery === "type" || c.visualStyle === "abstract" ? "abstract" : "generate" };
    if (img.source === "generate") {
      if (generateBudget <= 0) img = { ...img, source: reel || j === 0 ? "abstract" : "none" };
      else generateBudget--;
    }
    if (["generate", "stock", "video", "brand"].includes(img.source) && !img.prompt && !img.brief) img = { ...img, prompt: fallbackPrompt(s) };
    // Reels and carousels: never the same photo twice.
    const key = img.source === "brand" ? `b${img.brandPhoto}` : img.source === "upload" ? `u${img.upload}` : null;
    if (key && seen.has(key)) img = { ...img, source: img.brief || img.prompt ? "generate" : "abstract", prompt: img.prompt ?? fallbackPrompt(s) };
    if (key) seen.add(key);
    // Typographic compositions have no image slot: don't fetch or generate anything.
    if (composition === "typeonly") img = { ...img, source: "none" };
    return img;
  });
  // The user's uploads must appear in every concept (one per concept, rotated across concepts).
  if (uploads.length && composition !== "typeonly" && !slideImages.some((x) => x.source === "upload")) {
    const u = uploads[i % uploads.length];
    slideImages = slideImages.map((x, j) => (j === 0 ? { ...x, source: "upload", upload: u.index } : x));
  }
  if (slideImages.some((x) => x.source === "brand")) shared.brandConcepts++;
  const visualStyle = VISUAL_STYLES.includes(c.visualStyle) ? c.visualStyle : "editorial";

  const anim = theme.animation;
  const timeline: Scene[] | null =
    req.format === "reel"
      ? slides.map((_, j) => {
          const t = c.timeline?.[j];
          return {
            durationSec: t?.durationSec ?? (j === n - 1 ? anim.lastSceneSec : anim.sceneSec),
            imageMotion: slideImages[j]?.source === "abstract" && (!t || t.imageMotion === "still") ? "parallax" : (t?.imageMotion ?? anim.imageMotions[j % anim.imageMotions.length]),
            textIn: t?.textIn ?? anim.textIn,
            transition: t?.transition ?? anim.transition,
          };
        })
      : null;

  const hashtags = Array.from(new Set(c.hashtags.map((h) => `#${h.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}`).filter((h) => h.length > 2))).slice(0, 15);
  const copySlides: SlideCopy[] = slides.map((s, j) => ({ role: s.role, kicker: s.kicker, headline: s.headline, body: s.body, bullets: s.bullets, stat: s.stat, useImage: slideImages[j].source !== "none" }));

  const dir: DesignDirection = {
    engine: "design-v1",
    theme: theme.id,
    composition,
    surface,
    visualStyle,
    slideImages,
    timeline,
    name: c.name,
    direction: c.direction,
    storytelling: c.storytelling,
    layout: LEGACY_LAYOUT[composition],
    tone: surface === "paper" ? "light" : surface,
    imagePrompts: slideImages.filter((s) => s.source !== "none").map((s) => s.prompt ?? ""),
    slides: copySlides,
    cta: null,
    caption: c.caption,
    hashtags,
  };
  return dropUnsupportedStats(dir, req.profile, req.topic);
}

export const COMPOSITION_LABELS: Record<CompositionId, string> = {
  fullbleed: "Full-bleed photo",
  split: "Split panel",
  editorial: "Editorial",
  poster: "Poster",
  card: "Floating card",
  frame: "Gallery frame",
  duo: "Duo frames",
  sidebar: "Sidebar",
  stack: "Lesson stack",
  typeonly: "Typographic",
};
