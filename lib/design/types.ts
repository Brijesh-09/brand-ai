/**
 * Lumora design system: types shared by themes, compositions, the creative director and QA.
 *
 * A Theme is a flexible design system (personality, typography, spacing, decoration, imagery
 * treatment, animation), not a template. It allows several Compositions (geometric layouts),
 * each of which knows how to lay itself out for every format and safe zone.
 */
import type { ContentFormat, SlideRole } from "@/lib/schemas";

export const COMPOSITIONS = ["fullbleed", "split", "editorial", "poster", "card", "frame", "duo", "sidebar", "stack", "typeonly"] as const;
export type CompositionId = (typeof COMPOSITIONS)[number];

export const SURFACES = ["brand", "light", "dark", "paper"] as const;

/** Photographic/graphic look applied on top of the theme (grading, overlays, texture). */
export const VISUAL_STYLES = ["cinematic", "minimalist", "luxury", "editorial", "playful", "futuristic", "lifestyle", "abstract", "festive"] as const;
export type VisualStyle = (typeof VISUAL_STYLES)[number];

/** Procedural backdrops rendered locally (no API cost). */
export const ABSTRACT_KINDS = ["gradient", "mesh", "texture", "shapes", "bokeh", "lines"] as const;
export type AbstractKind = (typeof ABSTRACT_KINDS)[number];

/** How a user-uploaded image should be used. */
export const UPLOAD_ROLES = ["auto", "background", "subject", "style"] as const;
export type UploadRole = (typeof UPLOAD_ROLES)[number];
export type Surface = (typeof SURFACES)[number];

export const IMAGE_MOTIONS = ["push-in", "pull-out", "pan-left", "pan-right", "pan-up", "still", "cinematic", "parallax"] as const;
export type ImageMotion = (typeof IMAGE_MOTIONS)[number];
export const TEXT_INS = ["rise", "fade", "slide-left", "drop"] as const;
export type TextIn = (typeof TEXT_INS)[number];
export const TRANSITIONS = ["fade", "dissolve", "slideleft", "slideup", "wipeleft", "smoothleft", "circleopen"] as const;
export type Transition = (typeof TRANSITIONS)[number];

export type AnimationConfig = {
  sceneSec: number;
  lastSceneSec: number;
  transition: Transition;
  transitionSec: number;
  textIn: TextIn;
  /** Image motions cycled across scenes. */
  imageMotions: ImageMotion[];
};

export type TextSlotKey = "kicker" | "headline" | "body" | "bullets" | "stat";

export type TextSlot = {
  key: TextSlotKey;
  maxChars: number;
  /** Bullet count limit for "bullets". */
  maxItems?: number;
  instructions: string;
};

export type ImageSlotKey = "hero" | "detail" | "accent";

export type ImageSlot = {
  key: ImageSlotKey;
  instructions: string;
};

export type ImageTreatment = "natural" | "warm" | "mono" | "duotone" | "soft" | "vivid";
export type Decor = "none" | "rules" | "circles" | "corner" | "grain" | "grid" | "blob" | "frame-line";
export type KickerStyle = "label" | "pill" | "tag" | "number" | "none";

/** Visual tokens a composition reads. Everything else comes from the brand. */
export type ThemeStyle = {
  /** Preferred surfaces, first is default. */
  surfaces: Surface[];
  align: "left" | "center";
  margin: number;
  radius: number;
  headline: { weight: 400 | 500 | 600 | 700 | 800; case: "none" | "upper"; tracking: number; scale: number; lineHeight: number };
  body: { scale: number };
  kicker: KickerStyle;
  decor: Decor;
  imageTreatment: ImageTreatment;
  logo: "top-left" | "top-center" | "bottom-left";
  footer: "handle" | "none";
};

export type Theme = {
  id: string;
  name: string;
  personality: string;
  description: string;
  /** Free-text industry keywords used for scoring (lowercase). */
  industries: string[];
  /** Brand personality keywords that fit (lowercase). */
  traits: string[];
  /** Goals (sales/reach/engagement/trust) the theme serves best. */
  objectives: string[];
  formats: ContentFormat[];
  /** Compositions allowed per format; order = preference. */
  compositions: Partial<Record<ContentFormat, CompositionId[]>>;
  /** How much the theme relies on imagery: "photo" themes always use images, "type" rarely. */
  imagery: "photo" | "balanced" | "type";
  style: ThemeStyle;
  text: TextSlot[];
  images: ImageSlot[];
  animation: AnimationConfig;
  /** Extra direction for the creative director when this theme is chosen. */
  direction: string;
};

export type Box = { role: "text" | "image" | "logo" | "footer" | "counter"; x: number; y: number; w: number; h: number; overImageAllowed?: boolean };

export type FormatSpec = { w: number; h: number; safe: { top: number; bottom: number }; chrome: "post" | "carousel" | "vertical" };

export type SlideRoleT = SlideRole;
