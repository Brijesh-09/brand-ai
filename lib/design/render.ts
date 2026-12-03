import "server-only";
import satori from "satori";
import sharp, { type Sharp } from "sharp";
import type { BrandProfile, SlideCopy } from "@/lib/schemas";
import { contrast, hexToRgb, luminance, rgbToHex } from "@/lib/render/color";
import { resolveFont } from "@/lib/render/fonts";
import { compositionFor, type SlideCtx } from "./compositions";
import { buildPalette, W, type DesignFonts, type LogoAsset, type SlideReport } from "./primitives";
import type { DesignDirection } from "./spec";
import { themeById } from "./themes";
import type { Box, FormatSpec, ImageSlotKey, ImageTreatment, Theme, VisualStyle } from "./types";
import { fitImage } from "./visuals/fit";
import { applyVisualStyle } from "./visuals/grade";
import type { ContentFormat } from "@/lib/schemas";

export const FORMATS: Record<ContentFormat, FormatSpec> = {
  single: { w: W, h: 1350, safe: { top: 0, bottom: 0 }, chrome: "post" },
  carousel: { w: W, h: 1350, safe: { top: 0, bottom: 0 }, chrome: "carousel" },
  story: { w: W, h: 1920, safe: { top: 200, bottom: 250 }, chrome: "vertical" },
  reel: { w: W, h: 1920, safe: { top: 200, bottom: 380 }, chrome: "vertical" },
};

export type SlideImages = Partial<Record<ImageSlotKey, Buffer | null>> & {
  /** Keep the real appearance: crop/fit only, no theme treatment or style grading. */
  preserve?: boolean;
  fit?: "cover" | "contain";
  focus?: { x: number; y: number } | null;
  /** Stock video clip for this reel scene (the hero image is its poster frame). */
  video?: Buffer | null;
};
/**
 * Reel scene layers. Video scenes also carry the clip, the box it fills, and an RGBA overlay
 * (everything in the background layer except the photo, matted out) that sits on top of it.
 */
export type SceneLayers = { background: Buffer; text: Buffer; video?: { mp4: Buffer; box: { x: number; y: number; w: number; h: number }; overlay: Buffer } | null };
export type SlideResult = {
  index: number;
  png: Buffer;
  layers: SceneLayers | null;
  report: SlideReport;
  boxes: Box[];
  composition: string;
  minContrast: number;
  imageNotes: string[];
};

const dataUrl = (buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString("base64")}`;

const fontCache = new Map<string, Promise<DesignFonts>>();
export function loadDesignFonts(profile: BrandProfile, theme: Theme): Promise<DesignFonts> {
  const key = `${profile.fonts.heading}|${profile.fonts.body}|${theme.style.headline.weight}`;
  let p = fontCache.get(key);
  if (!p) {
    p = (async () => {
      const [heading, body, bodyBold] = await Promise.all([
        resolveFont(profile.fonts.heading, theme.style.headline.weight),
        resolveFont(profile.fonts.body, 400),
        resolveFont(profile.fonts.body, 700),
      ]);
      return { heading, headingWeight: heading.weight, body, bodyBold };
    })();
    fontCache.set(key, p);
    p.catch(() => fontCache.delete(key));
  }
  return p;
}

export async function prepareLogo(png: Buffer | null): Promise<LogoAsset | null> {
  if (!png) return null;
  try {
    const { data, info } = await sharp(png).ensureAlpha().resize(64, 64, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i + 3] < 128) continue;
      sum += luminance({ r: data[i], g: data[i + 1], b: data[i + 2] });
      n++;
    }
    const meta = await sharp(png).metadata();
    return { src: dataUrl(await sharp(png).png().toBuffer(), "image/png"), w: meta.width ?? 200, h: meta.height ?? 80, luminance: n ? sum / n : 0.5 };
  } catch {
    return null;
  }
}

/** Theme image treatment, applied deterministically after cropping. */
function treat(img: Sharp, t: ImageTreatment, brand: string): Sharp {
  switch (t) {
    case "warm":
      return img.recomb([
        [1.06, 0.02, 0],
        [0, 1.0, 0],
        [0, 0, 0.9],
      ]);
    case "soft":
      return img.modulate({ saturation: 0.82, brightness: 1.02 }).gamma(1.05);
    case "mono":
      return img.greyscale();
    case "duotone":
      return img.greyscale().tint(brand);
    case "vivid":
      return img.modulate({ saturation: 1.16 });
    default:
      return img;
  }
}

async function cropTo(buf: Buffer, w: number, h: number, t: ImageTreatment, brand: string, o: { preserve?: boolean; fit?: "cover" | "contain"; focus?: { x: number; y: number } | null; style?: VisualStyle; backdrop: string }) {
  const fitted = await fitImage(buf, w, h, { fit: o.fit, focus: o.focus, backdrop: o.backdrop });
  // Preserved assets (products, people, the brand's own photos) are only cropped, never re-graded.
  if (o.preserve) return fitted;
  const treated = await treat(sharp(fitted), t, brand).jpeg({ quality: 92 }).toBuffer();
  return applyVisualStyle(treated, o.style, w, h);
}

const solid = (hex: string) => sharp({ create: { width: 8, height: 8, channels: 3, background: hex } }).png().toBuffer();

/**
 * Matte the photo out of a background layer: render it once over black and once over white;
 * where they differ the photo shows through, and the difference gives the overlay's alpha.
 */
async function matteOverlay(overBlack: Buffer, overWhite: Buffer) {
  const [a, b] = await Promise.all([sharp(overBlack).removeAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(overWhite).removeAlpha().raw().toBuffer({ resolveWithObject: true })]);
  const { width, height } = a.info;
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0, k = 0; i < a.data.length; i += 3, k += 4) {
    const diff = (b.data[i] - a.data[i] + b.data[i + 1] - a.data[i + 1] + b.data[i + 2] - a.data[i + 2]) / 3;
    const alpha = Math.min(1, Math.max(0, 1 - diff / 255));
    out[k + 3] = Math.round(alpha * 255);
    if (alpha > 0.003) {
      out[k] = Math.min(255, Math.round(a.data[i] / alpha));
      out[k + 1] = Math.min(255, Math.round(a.data[i + 1] / alpha));
      out[k + 2] = Math.min(255, Math.round(a.data[i + 2] / alpha));
    }
  }
  return sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

/** A tighter detail crop of the hero, used when a layout wants a second frame (no extra image call). */
async function detailCrop(buf: Buffer) {
  const meta = await sharp(buf).metadata();
  const w = meta.width ?? 1024;
  const h = meta.height ?? 1024;
  const cw = Math.round(w * 0.5);
  const ch = Math.round(h * 0.5);
  return sharp(buf)
    .extract({ left: Math.round((w - cw) * 0.62), top: Math.round((h - ch) * 0.55), width: cw, height: ch })
    .toBuffer();
}

/** Scrim opacity that keeps white text at >= 4.5:1 over the photo's lower region. */
async function scrimFor(cropped: Buffer, deep: string, h: number) {
  const from = h > 1350 ? 0.42 : 0.5;
  const region = await sharp(cropped).extract({ left: 0, top: Math.round(h * from), width: W, height: Math.round(h * (1 - from)) }).stats();
  const [r, g, b] = region.channels;
  const bright = { r: Math.min(255, r.mean + r.stdev), g: Math.min(255, g.mean + g.stdev), b: Math.min(255, b.mean + b.stdev) };
  const d = hexToRgb(deep);
  for (let a = 0.55; a <= 0.95; a += 0.05) {
    const c = contrast("#FFFFFF", rgbToHex({ r: bright.r * (1 - a) + d.r * a, g: bright.g * (1 - a) + d.g * a, b: bright.b * (1 - a) + d.b * a }));
    if (c >= 4.5) return { alpha: Number(a.toFixed(2)), contrast: c };
  }
  return { alpha: 0.95, contrast: contrast("#FFFFFF", rgbToHex({ r: bright.r * 0.05 + d.r * 0.95, g: bright.g * 0.05 + d.g * 0.95, b: bright.b * 0.05 + d.b * 0.95 })) };
}

export type RenderDesignInput = {
  format: ContentFormat;
  profile: BrandProfile;
  direction: DesignDirection;
  images: SlideImages[];
  logoPng: Buffer | null;
  /** Override the composition for specific slides (QA corrections). */
  compositionOverride?: Record<number, string>;
  /** Override copy for specific slides (QA copy fixes). */
  copyOverride?: Record<number, SlideCopy>;
  only?: number[];
};

export async function renderDesign(input: RenderDesignInput): Promise<SlideResult[]> {
  const { profile, direction } = input;
  const theme = themeById(direction.theme);
  const style = theme.style;
  const fmt = FORMATS[input.format];
  const fonts = await loadDesignFonts(profile, theme);
  const logo = await prepareLogo(input.logoPng);
  const palette = buildPalette(profile.colors, direction.surface);
  const handle = profile.website ? new URL(profile.website).hostname.replace(/^www\./, "") : null;
  const fontDefs = [
    { name: "Heading", data: fonts.heading.data, weight: fonts.headingWeight as 400, style: "normal" as const },
    { name: "Body", data: fonts.body.data, weight: 400 as const, style: "normal" as const },
    { name: "Body", data: fonts.bodyBold.data, weight: 700 as const, style: "normal" as const },
  ];
  const toPng = async (node: unknown) => {
    const svg = await satori(node as never, { width: W, height: fmt.h, fonts: fontDefs });
    return sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 8 }).toBuffer();
  };

  const out: SlideResult[] = [];
  for (let i = 0; i < direction.slides.length; i++) {
    if (input.only && !input.only.includes(i)) continue;
    const copy = input.copyOverride?.[i] ?? direction.slides[i];
    const compId = (input.compositionOverride?.[i] ?? direction.composition) as DesignDirection["composition"];
    const comp = compositionFor(compId);
    const src = input.images[i] ?? {};
    const hasImage = !!(src.hero ?? src.accent);
    const boxes = comp.imageBoxes(fmt, style, hasImage);
    const imageNotes: string[] = [];

    const imgs: SlideCtx["images"] = {};
    let heroBox: { x: number; y: number; w: number; h: number } | null = null;
    let scrimAlpha = 0.75;
    let minContrast = 21;
    for (const key of Object.keys(boxes) as ImageSlotKey[]) {
      const box = boxes[key]!;
      let raw = src[key] ?? null;
      if (!raw && key === "accent") raw = src.hero ?? null;
      if (!raw && key === "detail" && src.hero) raw = await detailCrop(src.hero);
      if (!raw && key === "hero") raw = src.accent ?? null;
      if (!raw) continue;
      if (key === "hero" || (key === "accent" && !src.hero)) heroBox = box;
      const meta = await sharp(raw).metadata();
      const upscale = Math.max(box.w / (meta.width ?? box.w), box.h / (meta.height ?? box.h));
      if (upscale > 1.8) imageNotes.push(`Slide ${i + 1}: ${key} image is low resolution for its frame (${Math.round(upscale * 100)}% upscale).`);
      const cropped = await cropTo(raw, box.w, box.h, style.imageTreatment, profile.colors.primary, { preserve: src.preserve, fit: key === "detail" ? "cover" : src.fit, focus: key === "detail" ? null : src.focus, style: direction.visualStyle, backdrop: palette.bg });
      imgs[key] = dataUrl(cropped, "image/jpeg");
      if (key === "hero" && comp.textOverImage) {
        const sc = await scrimFor(cropped, palette.deep, fmt.h);
        scrimAlpha = sc.alpha;
        minContrast = Math.min(minContrast, sc.contrast);
      }
    }

    const ctx: SlideCtx = { theme, style, p: palette, fonts, copy, index: i, total: direction.slides.length, fmt, layer: "full", images: imgs, scrimAlpha, logo, brandName: profile.businessName, handle };
    const composed = comp.render(ctx);
    for (const pr of composed.report.pairs) {
      if (pr.fg.startsWith("#") && pr.bg.startsWith("#") && !(comp.textOverImage && imgs.hero && pr.label !== "label")) minContrast = Math.min(minContrast, contrast(pr.fg, pr.bg));
    }
    const png = await toPng(composed.el);
    let layers: SceneLayers | null = null;
    if (input.format === "reel") {
      const [background, text] = await Promise.all([toPng(comp.render({ ...ctx, layer: "background" }).el), toPng(comp.render({ ...ctx, layer: "text" }).el)]);
      layers = { background, text, video: null };
      if (src.video && heroBox) {
        const slot = (Object.keys(imgs) as ImageSlotKey[]).find((k) => k === "hero" || k === "accent")!;
        const [black, white] = await Promise.all([solid("#000000"), solid("#FFFFFF")]);
        const [overBlack, overWhite] = await Promise.all([
          toPng(comp.render({ ...ctx, layer: "background", images: { ...imgs, [slot]: dataUrl(black, "image/png") } }).el),
          toPng(comp.render({ ...ctx, layer: "background", images: { ...imgs, [slot]: dataUrl(white, "image/png") } }).el),
        ]);
        layers.video = { mp4: src.video, box: heroBox, overlay: await matteOverlay(overBlack, overWhite) };
      }
    }
    out.push({ index: i, png, layers, report: composed.report, boxes: composed.boxes, composition: comp.id, minContrast, imageNotes });
  }
  return out;
}
