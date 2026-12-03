import { z } from "zod";

const FORMATS_TUPLE = ["single", "carousel", "story", "reel"] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color like #1A2B3C");

export const BrandProfileSchema = z.object({
  businessName: z.string().min(1).max(120),
  tagline: z.string().max(200),
  description: z.string().max(1200),
  industry: z.string().max(120),
  products: z.array(z.string().max(200)).max(12),
  targetAudience: z.string().max(600),
  positioning: z.string().max(600),
  customerProblems: z.array(z.string().max(200)).max(8),
  personality: z.array(z.string().max(40)).max(8),
  voice: z.string().max(400),
  visualStyle: z.string().max(400),
  imageryStyle: z.string().max(400),
  colors: z.object({
    primary: hex,
    secondary: hex,
    accent: hex,
    background: hex,
    text: hex,
  }),
  fonts: z.object({
    heading: z.string().max(80),
    body: z.string().max(80),
    detected: z.array(z.string().max(80)).max(6),
  }),
  logoUrl: z.string().max(2048).nullable(),
  website: z.string().max(2048).nullable(),
});
export type BrandProfile = z.infer<typeof BrandProfileSchema>;

export const IdeaScoreSchema = z.object({
  total: z.number(),
  relevance: z.number(),
  goal: z.number(),
  timeliness: z.number(),
  originality: z.number(),
});
export type IdeaScore = z.infer<typeof IdeaScoreSchema>;

/** The trend an idea was built around (verified live/news, or a seasonal calendar event). */
export const IdeaTrendSchema = z.object({
  id: z.string(),
  kind: z.enum(["seasonal", "live", "news"]),
  title: z.string(),
  date: z.string().nullable(),
  sourceName: z.string().nullable(),
  sourceUrl: z.string().nullable(),
});

export const IdeaSchema = z.object({
  id: z.string(),
  title: z.string(),
  hook: z.string(),
  angle: z.string(),
  /** Display label: the content pattern's category (older ideas: a content pillar). */
  pillar: z.string(),
  suggestedFormat: z.enum(FORMATS_TUPLE),
  // Strategy fields (optional for ideas created before the strategy engine).
  goal: z.string().optional(),
  objective: z.string().optional(),
  visual: z.string().optional(),
  cta: z.string().optional(),
  why: z.string().optional(),
  patternId: z.string().optional(),
  patternName: z.string().optional(),
  trend: IdeaTrendSchema.nullable().optional(),
  score: IdeaScoreSchema.optional(),
});
export type ContentIdea = z.infer<typeof IdeaSchema>;

export const LAYOUTS = ["immersive", "split", "editorial", "bold", "card"] as const;
export type LayoutFamily = (typeof LAYOUTS)[number];

export const SLIDE_ROLES = ["cover", "point", "list", "stat", "quote", "cta"] as const;
export type SlideRole = (typeof SLIDE_ROLES)[number];

export const SlideCopySchema = z.object({
  role: z.enum(SLIDE_ROLES),
  kicker: z.string().nullable(),
  headline: z.string(),
  body: z.string().nullable(),
  bullets: z.array(z.string()).nullable(),
  stat: z.string().nullable(),
  useImage: z.boolean(),
});
export type SlideCopy = z.infer<typeof SlideCopySchema>;

export const ConceptDirectionSchema = z.object({
  name: z.string(),
  direction: z.string(),
  storytelling: z.string(),
  layout: z.enum(LAYOUTS),
  tone: z.enum(["brand", "light", "dark"]),
  imagePrompts: z.array(z.string()),
  slides: z.array(SlideCopySchema),
  cta: z.string().nullable(),
  caption: z.string(),
  hashtags: z.array(z.string()),
});
export type ConceptDirection = z.infer<typeof ConceptDirectionSchema>;

export type JobStep = { key: string; label: string; status: "pending" | "active" | "done" | "failed" };

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

export type ConceptStatus = "queued" | "directing" | "imaging" | "rendering" | "succeeded" | "failed";

export const FORMATS = ["single", "carousel", "story", "reel"] as const;
export type ContentFormat = (typeof FORMATS)[number];

/** A rendered asset. Reels are videos with a PNG cover frame. */
export type SlideFile = {
  path: string;
  width: number;
  height: number;
  url?: string;
  kind?: "image" | "video";
  durationSec?: number;
  posterPath?: string;
  posterUrl?: string;
};

export type ValidationReport = {
  dimensions: boolean;
  contrast: { min: number; pass: boolean };
  textFit: boolean;
  proofread: { changed: boolean; notes: string[] };
  brand: { paletteOnly: boolean; logo: boolean };
  imageFallback: boolean;
  warnings: string[];
  /** Design engine checks (absent on content made before the design engine). */
  layout?: { pass: boolean; issues: string[]; corrected: string[] };
  safeZones?: boolean;
  assets?: { brand: number; stock: number; generated: number; reused: number; none: number; regenerated: number; missing?: number; upload?: number; video?: number; abstract?: number };
  claims?: { checked: boolean; fixed: string[] };
  repetition?: { pass: boolean; note: string | null };
  theme?: { id: string; name: string; composition: string };
};

export type ConceptView = {
  id: string;
  position: number;
  status: ConceptStatus;
  name: string | null;
  direction: string | null;
  layout: LayoutFamily | null;
  /** "Theme · Composition" for design-engine concepts. */
  design: string | null;
  caption: string | null;
  hashtags: string[];
  slides: SlideFile[];
  validation: ValidationReport | null;
  error: string | null;
  version: number;
  /** Visuals can be swapped without regenerating (design-engine concepts). */
  editable?: boolean;
  /** Slides/scenes in the design (a reel's scenes live inside one video). */
  sceneCount?: number | null;
};

export type GenerationView = {
  id: string;
  format: ContentFormat;
  topic: string;
  status: "queued" | "running" | "succeeded" | "partial" | "failed";
  error: string | null;
  createdAt: string;
  brandName: string | null;
  /** The strategy behind the post, when it came from an idea or trend. */
  strategy: { pattern: string | null; objective: string | null; goal: string | null; trend: { title: string; kind: string; sourceUrl: string | null } | null } | null;
  concepts: ConceptView[];
};
