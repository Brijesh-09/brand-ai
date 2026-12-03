import type { BrandProfile, ContentFormat } from "@/lib/schemas";
import type { ImageDirective, VisualBrief } from "../spec";
import type { CompositionId, VisualStyle } from "../types";

/** Where text and design elements will sit, so generated backdrops leave room for them. */
export function negativeSpaceFor(composition: CompositionId, format: ContentFormat) {
  const vertical = format === "story" || format === "reel";
  switch (composition) {
    case "fullbleed":
      return vertical
        ? "Backdrop for overlaid typography: subject in the upper half; the lower 45% calm, soft and uncluttered (no busy detail); top 10% clear for the logo."
        : "Backdrop for overlaid typography: subject in the upper 55%; the lower 40% calm, soft and uncluttered.";
    case "poster":
      return "Single centered subject that still reads when cropped into a circle; plain surroundings.";
    case "split":
      return "Subject centered with even breathing room; nothing important at the very bottom edge.";
    case "card":
      return "Calm, evenly textured scene; the central area may be covered by a card.";
    default:
      return "One clear focal subject with breathing room around it.";
  }
}

const STYLE_LOOK: Record<VisualStyle, string> = {
  cinematic: "cinematic film still, anamorphic feel, dramatic directional light, rich shadows, subtle haze",
  minimalist: "minimalist, clean, generous empty space, soft even light, restrained palette",
  luxury: "quiet luxury, refined materials, warm low-key lighting, polished editorial finish",
  editorial: "magazine editorial photography, considered composition, natural light, crisp detail",
  playful: "playful, bright, cheerful colour accents, energetic composition",
  futuristic: "futuristic, sleek surfaces, cool tones, soft neon or glow accents, precise geometry",
  lifestyle: "authentic lifestyle photography, candid, warm natural light, real environments",
  abstract: "abstract, sculptural forms, gradients of light, no recognisable scene",
  festive: "festive, warm celebratory light, subtle bokeh, seasonal details, joyful but tasteful",
};

/** Build a text-free generation prompt from a visual brief. */
export function briefToPrompt(d: ImageDirective, o: { profile: BrandProfile; style?: VisualStyle; composition: CompositionId; format: ContentFormat; styleReference?: string | null; themeInstructions?: string }) {
  const b: VisualBrief | null = d.brief;
  const vertical = o.format === "story" || o.format === "reel";
  const parts = b
    ? [
        `${b.subject}.`,
        `Setting: ${b.background}.`,
        `Lighting: ${b.lighting}.`,
        `Composition: ${b.composition}. Camera: ${b.camera}.`,
        `Mood: ${b.mood}. Palette: ${b.palette}, harmonising with ${o.profile.colors.primary} and ${o.profile.colors.secondary}.`,
        `Negative space: ${b.negativeSpace}`,
      ]
    : [d.prompt ?? ""];
  return [
    ...parts,
    o.style ? `Look: ${STYLE_LOOK[o.style]}.` : "",
    o.themeInstructions ? `Art direction: ${o.themeInstructions}` : "",
    o.profile.imageryStyle ? `Brand imagery: ${o.profile.imageryStyle}.` : "",
    o.styleReference ? `Match this reference style: ${o.styleReference}.` : "",
    negativeSpaceFor(o.composition, o.format),
    vertical ? "Vertical 9:16 aspect ratio." : "Portrait 4:5 aspect ratio.",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A stock search query from the directive (explicit query first, then the brief's subject). */
export function stockQueryFor(d: ImageDirective) {
  if (d.stockQuery?.trim()) return d.stockQuery.trim();
  const s = d.brief?.subject ?? d.prompt ?? "";
  return s.replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 5).join(" ");
}
