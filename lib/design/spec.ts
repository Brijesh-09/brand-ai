import { z } from "zod";
import { SLIDE_ROLES, type ConceptDirection } from "@/lib/schemas";
import { ABSTRACT_KINDS, COMPOSITIONS, IMAGE_MOTIONS, SURFACES, TEXT_INS, TRANSITIONS, VISUAL_STYLES, type VisualStyle } from "./types";

/** A photographer/art-director brief for one visual. Turned into a generation prompt or a stock query. */
export const VisualBriefSchema = z.object({
  subject: z.string().describe("What is in the frame, specific to the brand (max 14 words)"),
  background: z.string().describe("Setting (max 8 words)"),
  lighting: z.string().describe("max 6 words"),
  composition: z.string().describe("Framing and where the subject sits (max 10 words)"),
  mood: z.string().describe("max 4 words"),
  camera: z.string().describe("Angle and lens, e.g. 'low angle, 35mm' (max 6 words)"),
  palette: z.string().describe("Colours in harmony with the brand (max 8 words)"),
  negativeSpace: z.string().describe("Where it must stay calm for text, e.g. 'lower 45% plain' (max 8 words)"),
});
export type VisualBrief = z.infer<typeof VisualBriefSchema>;

export const IMAGE_SOURCES = ["brand", "upload", "stock", "video", "generate", "abstract", "none"] as const;
export type ImageSource = (typeof IMAGE_SOURCES)[number];

/** Where a slide's visual should come from. Text, logos and shapes are never part of an image. */
export const ImageDirectiveSchema = z.object({
  source: z
    .enum(IMAGE_SOURCES)
    .describe(
      "brand = the brand's own website photo (only if listed); upload = the user's uploaded image (only if listed); stock = stock photo search; video = stock video clip (reels only, if available); generate = new AI image from the brief; abstract = designed gradient/texture/shape backdrop (no photo); none = typography only",
    ),
  brandPhoto: z.number().int().nullable().describe("Index of the brand photo when source is brand, else null"),
  upload: z.number().int().nullable().describe("Index of the user upload when source is upload, else null"),
  stockQuery: z.string().nullable().describe("2-5 word stock search query when source is stock or video, else null"),
  abstract: z.enum(ABSTRACT_KINDS).nullable().describe("Backdrop kind when source is abstract, else null"),
  brief: VisualBriefSchema.nullable().describe("Visual brief for generate/stock (also the fallback), else null"),
  prompt: z.string().nullable().describe("Only when there is no brief: a short text-free image prompt; else null"),
});
export type ImageDirective = z.infer<typeof ImageDirectiveSchema>;

export const DesignSlideSchema = z.object({
  role: z.enum(SLIDE_ROLES),
  kicker: z.string().nullable(),
  headline: z.string(),
  body: z.string().nullable(),
  bullets: z.array(z.string()).nullable(),
  stat: z.string().nullable(),
  image: ImageDirectiveSchema,
});

export const SceneSchema = z.object({
  durationSec: z.number().min(2).max(5),
  imageMotion: z.enum(IMAGE_MOTIONS),
  textIn: z.enum(TEXT_INS),
  transition: z.enum(TRANSITIONS).describe("Transition into the next scene"),
});
export type Scene = z.infer<typeof SceneSchema>;

export const DesignConceptSchema = z.object({
  name: z.string(),
  direction: z.string().describe("Creative direction: why this theme, layout and story fit the brand and goal"),
  storytelling: z.string(),
  themeId: z.string(),
  composition: z.enum(COMPOSITIONS),
  surface: z.enum(SURFACES),
  visualStyle: z.enum(VISUAL_STYLES).describe("Overall photographic/graphic look"),
  slides: z.array(DesignSlideSchema),
  caption: z.string(),
  hashtags: z.array(z.string()),
  timeline: z.array(SceneSchema).nullable().describe("Reels only: one entry per scene, else null"),
});
export type DesignConcept = z.infer<typeof DesignConceptSchema>;

/**
 * What a slide's visual actually resolved to. Persisted so a design can be re-rendered, a single
 * background replaced, and repetition tracked without re-fetching or re-generating anything.
 */
export type AssetRef = {
  /** Stable identity used for repetition tracking, e.g. "brand:<path>", "stock:pexels:123". */
  key: string;
  source: Exclude<ImageSource, "none">;
  /** Storage path for brand photos, uploads and generated images. */
  path?: string | null;
  /** Remote URL for stock photos/videos. */
  url?: string | null;
  /** Abstract backdrop recipe. */
  abstract?: { kind: string; seed: number } | null;
  /** Keep the real appearance (products, people, brand assets): crop/fit only, no grading. */
  preserve?: boolean;
  /** "contain" keeps the whole subject visible on a soft extended backdrop. */
  fit?: "cover" | "contain";
  /** Focal point 0..1 used for smart crops. */
  focus?: { x: number; y: number } | null;
  credit?: string | null;
};

/** Stored on concepts.direction: backwards compatible with the original ConceptDirection. */
export type DesignDirection = ConceptDirection & {
  engine: "design-v1";
  theme: string;
  composition: (typeof COMPOSITIONS)[number];
  surface: (typeof SURFACES)[number];
  visualStyle?: VisualStyle;
  slideImages: ImageDirective[];
  /** Resolved visuals per slide (null = typography only). Absent on older designs. */
  slideAssets?: (AssetRef | null)[];
  timeline: Scene[] | null;
};

export function isDesignDirection(d: unknown): d is DesignDirection {
  return !!d && typeof d === "object" && (d as { engine?: string }).engine === "design-v1";
}
