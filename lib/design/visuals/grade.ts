import "server-only";
import sharp, { type OverlayOptions, type Sharp } from "sharp";
import type { VisualStyle } from "../types";
import { grain } from "./abstract";

/**
 * Visual-style grading and overlays applied after cropping. Never applied to preserved assets
 * (user products, people, brand photos the user asked to keep as-is).
 */
function vignetteSvg(w: number, h: number, strength: number) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="v" cx=".5" cy=".46" r=".72"><stop offset=".58" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${strength}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#v)"/></svg>`,
  );
}

type Recipe = { op?: (s: Sharp) => Sharp; vignette?: number; grain?: number; glow?: string };

const RECIPES: Record<VisualStyle, Recipe> = {
  cinematic: {
    op: (s) =>
      s
        .recomb([
          [1.05, 0.03, -0.02],
          [0, 1.0, 0.02],
          [-0.02, 0.04, 1.02],
        ])
        .linear(1.08, -8)
        .modulate({ saturation: 0.92 }),
    vignette: 0.42,
    grain: 16,
  },
  minimalist: { op: (s) => s.modulate({ saturation: 0.86, brightness: 1.03 }) },
  luxury: {
    op: (s) =>
      s
        .recomb([
          [1.04, 0.02, 0],
          [0, 1.0, 0],
          [0, 0, 0.92],
        ])
        .modulate({ saturation: 0.9 })
        .linear(1.05, -6),
    vignette: 0.34,
    grain: 12,
  },
  editorial: { op: (s) => s.modulate({ saturation: 0.78 }).linear(1.1, -10), grain: 10 },
  playful: { op: (s) => s.modulate({ saturation: 1.14, brightness: 1.03 }) },
  futuristic: {
    op: (s) =>
      s
        .recomb([
          [0.95, 0, 0.05],
          [0, 1.0, 0.04],
          [0.02, 0.04, 1.08],
        ])
        .linear(1.1, -10),
    vignette: 0.3,
  },
  lifestyle: {
    op: (s) =>
      s
        .recomb([
          [1.04, 0.02, 0],
          [0, 1.0, 0],
          [0, 0, 0.95],
        ])
        .modulate({ brightness: 1.03 }),
  },
  abstract: {},
  festive: {
    op: (s) =>
      s
        .recomb([
          [1.06, 0.03, 0],
          [0, 1.01, 0],
          [0, 0, 0.92],
        ])
        .modulate({ saturation: 1.06 }),
    vignette: 0.28,
  },
};

export async function applyVisualStyle(jpeg: Buffer, style: VisualStyle | undefined, w: number, h: number): Promise<Buffer> {
  if (!style) return jpeg;
  const r = RECIPES[style];
  if (!r.op && !r.vignette && !r.grain) return jpeg;
  let img = sharp(jpeg);
  if (r.op) img = r.op(img);
  const layers: OverlayOptions[] = [];
  if (r.vignette) layers.push({ input: vignetteSvg(w, h, r.vignette) });
  if (r.grain) layers.push({ input: await grain(w, h, r.grain) });
  const graded = await img.jpeg({ quality: 92 }).toBuffer();
  return layers.length ? sharp(graded).composite(layers).jpeg({ quality: 88, mozjpeg: true }).toBuffer() : graded;
}
