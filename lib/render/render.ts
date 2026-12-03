import "server-only";
import satori from "satori";
import sharp from "sharp";
import type { BrandProfile, ConceptDirection, ValidationReport } from "@/lib/schemas";
import { contrast, hexToRgb, luminance, rgbToHex } from "./color";
import { resolveFont } from "./fonts";
import { buildTheme, H, imageBox, renderLayout, W, type Fonts, type RenderLayer, type SlideInput } from "./templates";

const dataUrl = (buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString("base64")}`;

async function loadFonts(profile: BrandProfile): Promise<Fonts> {
  const [heading, body, bodyBold] = await Promise.all([
    resolveFont(profile.fonts.heading, 800),
    resolveFont(profile.fonts.body, 400),
    resolveFont(profile.fonts.body, 700),
  ]);
  return { heading, body, bodyBold };
}

async function prepareLogo(png: Buffer | null) {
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
    const out = await sharp(png).png().toBuffer();
    return { src: dataUrl(out, "image/png"), w: meta.width ?? 200, h: meta.height ?? 80, luminance: n ? sum / n : 0.5 };
  } catch {
    return null;
  }
}

async function crop(img: Buffer, w: number, h: number) {
  return sharp(img).resize(w, h, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}

/** Find the scrim opacity that keeps white text readable over the lower part of a photo. */
async function scrimFor(cropped: Buffer, deep: string, h: number): Promise<{ alpha: number; contrast: number }> {
  // Text on tall 9:16 canvases starts higher, so measure from higher up.
  const from = h > H ? 0.42 : 0.5;
  const region = await sharp(cropped).extract({ left: 0, top: Math.round(h * from), width: W, height: Math.round(h * (1 - from)) }).stats();
  const [r, g, b] = region.channels;
  // Use mean + one standard deviation as a conservative "bright patch" estimate.
  const bright = { r: Math.min(255, r.mean + r.stdev), g: Math.min(255, g.mean + g.stdev), b: Math.min(255, b.mean + b.stdev) };
  const d = hexToRgb(deep);
  for (let a = 0.55; a <= 0.95; a += 0.05) {
    const blended = rgbToHex({ r: bright.r * (1 - a) + d.r * a, g: bright.g * (1 - a) + d.g * a, b: bright.b * (1 - a) + d.b * a });
    const c = contrast("#FFFFFF", blended);
    if (c >= 4.5) return { alpha: Number(a.toFixed(2)), contrast: c };
  }
  const blended = rgbToHex({ r: bright.r * 0.05 + d.r * 0.95, g: bright.g * 0.05 + d.g * 0.95, b: bright.b * 0.05 + d.b * 0.95 });
  return { alpha: 0.95, contrast: contrast("#FFFFFF", blended) };
}

export type RenderFormat = "single" | "carousel" | "story" | "reel";

/** Canvas + Instagram safe zones per format (stories/reels overlay UI at the top and bottom). */
export const FORMAT_SPEC: Record<RenderFormat, { h: number; chrome: SlideInput["chrome"]; safe: { top: number; bottom: number } }> = {
  single: { h: H, chrome: "post", safe: { top: 0, bottom: 0 } },
  carousel: { h: H, chrome: "carousel", safe: { top: 0, bottom: 0 } },
  story: { h: 1920, chrome: "vertical", safe: { top: 200, bottom: 250 } },
  reel: { h: 1920, chrome: "vertical", safe: { top: 200, bottom: 380 } },
};

export type RenderInput = {
  format?: RenderFormat;
  profile: BrandProfile;
  direction: ConceptDirection;
  images: (Buffer | null)[]; // one per slide with useImage, in order
  logoPng: Buffer | null;
  proofNotes?: string[];
  proofChanged?: boolean;
  /** Why images were unavailable (e.g. rate limits), surfaced to the user as warnings. */
  imageWarnings?: string[];
};

export type SceneLayers = { background: Buffer; text: Buffer };

export async function renderConcept(input: RenderInput): Promise<{ slides: Buffer[]; layers: SceneLayers[]; validation: ValidationReport }> {
  const { profile, direction } = input;
  const format = input.format ?? (direction.slides.length > 1 ? "carousel" : "single");
  const spec = FORMAT_SPEC[format];
  const h = spec.h;
  const fonts = await loadFonts(profile);
  const theme = buildTheme(profile.colors, direction.tone);
  const logo = await prepareLogo(input.logoPng);
  const handle = profile.website ? new URL(profile.website).hostname.replace(/^www\./, "") : null;
  const box = imageBox(direction.layout, h);

  const warnings: string[] = [];
  let imageFallback = false;
  let minContrast = 21;
  let textFit = true;
  let dimensions = true;

  const firstImage = input.images.find((i) => !!i) ?? null;
  const backdrop = firstImage
    ? dataUrl(await sharp(firstImage).resize(W, h, { fit: "cover" }).blur(38).modulate({ brightness: 0.7 }).jpeg({ quality: 70 }).toBuffer(), "image/jpeg")
    : null;

  const fontDefs = [
    { name: "Heading", data: fonts.heading.data, weight: 800 as const, style: "normal" as const },
    { name: "Body", data: fonts.body.data, weight: 400 as const, style: "normal" as const },
    { name: "Body", data: fonts.bodyBold.data, weight: 700 as const, style: "normal" as const },
  ];

  const slides: Buffer[] = [];
  const layers: SceneLayers[] = [];
  let imgIdx = 0;
  for (let i = 0; i < direction.slides.length; i++) {
    const copy = direction.slides[i];
    let image: string | null = null;
    let scrimAlpha = 0.75;
    if (copy.useImage) {
      const raw = input.images[imgIdx++] ?? null;
      if (raw) {
        const cropped = await crop(raw, box.w, box.h);
        image = dataUrl(cropped, "image/jpeg");
        if (direction.layout === "immersive") {
          const sc = await scrimFor(cropped, theme.deep, h);
          scrimAlpha = sc.alpha;
          minContrast = Math.min(minContrast, sc.contrast);
        }
      } else {
        imageFallback = true;
      }
    }

    const slide: SlideInput = {
      layout: direction.layout,
      theme,
      fonts,
      copy,
      cta: direction.cta,
      index: i,
      total: direction.slides.length,
      image,
      backdrop: direction.layout === "immersive" ? backdrop : null,
      scrimAlpha,
      logo,
      brandName: profile.businessName,
      handle,
      h,
      safe: spec.safe,
      chrome: spec.chrome,
    };
    const { el, report } = renderLayout(slide);
    for (const p of report.pairs) {
      if (p.fg.startsWith("#") && p.bg.startsWith("#")) minContrast = Math.min(minContrast, contrast(p.fg, p.bg));
    }
    if (report.truncated.length) {
      textFit = false;
      warnings.push(`Slide ${i + 1}: shortened ${report.truncated.join(", ")} to fit`);
    }

    const toPng = async (node: unknown) => {
      const svg = await satori(node as never, { width: W, height: h, fonts: fontDefs });
      return sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 8 }).toBuffer();
    };
    const png = await toPng(el);
    // Reels animate the copy over a moving background, so render the two layers separately too.
    if (format === "reel") {
      const layer = (l: RenderLayer) => toPng(renderLayout({ ...slide, layer: l }).el);
      const [background, text] = await Promise.all([layer("background"), layer("text")]);
      layers.push({ background, text });
    }
    const meta = await sharp(png).metadata();
    if (meta.width !== W || meta.height !== h) {
      dimensions = false;
      warnings.push(`Slide ${i + 1}: unexpected size ${meta.width}x${meta.height}`);
    }
    slides.push(png);
  }

  if (imageFallback) {
    warnings.push("Image generation was unavailable for some slides; used a brand graphic layout instead.");
    for (const w of input.imageWarnings ?? []) warnings.push(w);
  }
  if (fonts.heading.family !== profile.fonts.heading) warnings.push(`Heading font "${profile.fonts.heading}" unavailable; used ${fonts.heading.family}.`);
  const contrastPass = minContrast >= 4.5;
  if (!contrastPass) warnings.push(`Lowest text contrast is ${minContrast.toFixed(1)}:1`);

  const palette = new Set(Object.values(profile.colors).map((c) => c.toUpperCase()));
  const paletteOnly = [theme.fill, theme.accent].every((c) => palette.has(c.toUpperCase()));

  return {
    slides,
    layers,
    validation: {
      dimensions,
      contrast: { min: Number(minContrast.toFixed(2)), pass: contrastPass },
      textFit,
      proofread: { changed: !!input.proofChanged, notes: input.proofNotes ?? [] },
      brand: { paletteOnly, logo: !!logo },
      imageFallback,
      warnings,
    },
  };
}
