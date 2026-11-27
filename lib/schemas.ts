import { z } from "zod";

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

export const IdeaSchema = z.object({
  id: z.string(),
  title: z.string(),
  hook: z.string(),
  angle: z.string(),
  pillar: z.string(),
  suggestedFormat: z.enum(["single", "carousel"]),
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

export type SlideFile = { path: string; width: number; height: number; url?: string };

export type ValidationReport = {
  dimensions: boolean;
  contrast: { min: number; pass: boolean };
  textFit: boolean;
  proofread: { changed: boolean; notes: string[] };
  brand: { paletteOnly: boolean; logo: boolean };
  imageFallback: boolean;
  warnings: string[];
};

export type ConceptView = {
  id: string;
  position: number;
  status: ConceptStatus;
  name: string | null;
  direction: string | null;
  layout: LayoutFamily | null;
  caption: string | null;
  hashtags: string[];
  slides: SlideFile[];
  validation: ValidationReport | null;
  error: string | null;
  version: number;
};

export type GenerationView = {
  id: string;
  format: "single" | "carousel";
  topic: string;
  status: "queued" | "running" | "succeeded" | "partial" | "failed";
  error: string | null;
  createdAt: string;
  brandName: string | null;
  concepts: ConceptView[];
};
