import "server-only";
import sharp from "sharp";
import { hexToRgb, mix, rgbToHex } from "@/lib/render/color";
import type { AbstractKind } from "../types";

/**
 * Procedural backdrops in the brand palette: gradients, mesh blurs, paper texture, geometric
 * shapes, bokeh and contour lines. Rendered locally from SVG (no API calls), seeded so a design
 * can be re-rendered identically and varied deliberately.
 */
export type AbstractPalette = { primary: string; secondary: string; accent: string; background: string; deep: string };

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grainCache = new Map<string, Promise<Buffer>>();
/** Subtle monochrome film grain (cached per size). */
export function grain(w: number, h: number, alpha = 18) {
  const k = `${w}x${h}:${alpha}`;
  let p = grainCache.get(k);
  if (!p) {
    const r = rng(7);
    const px = Buffer.alloc(w * h * 2);
    for (let i = 0; i < w * h; i++) {
      px[i * 2] = r() < 0.5 ? 0 : 255;
      px[i * 2 + 1] = Math.round(r() * alpha);
    }
    p = sharp(px, { raw: { width: w, height: h, channels: 2 } }).png().toBuffer();
    grainCache.set(k, p);
  }
  return p;
}

export async function renderAbstract(kind: AbstractKind, seed: number, pal: AbstractPalette, w: number, h: number): Promise<Buffer> {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const colors = [pal.primary, pal.secondary, pal.accent];
  const base = kind === "bokeh" ? pal.deep : kind === "texture" ? mix(pal.secondary, pal.background, 0.45) : pal.primary;
  const defs: string[] = [];
  const body: string[] = [];

  switch (kind) {
    case "gradient": {
      const a = Math.round(r() * 360);
      defs.push(`<linearGradient id="g" gradientTransform="rotate(${a} .5 .5)"><stop offset="0" stop-color="${pal.deep}"/><stop offset=".55" stop-color="${pal.primary}"/><stop offset="1" stop-color="${mix(pal.primary, pal.accent, 0.55)}"/></linearGradient>`);
      defs.push(`<radialGradient id="hl" cx="${0.2 + r() * 0.6}" cy="${0.15 + r() * 0.3}" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`);
      body.push(`<rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#hl)"/>`);
      break;
    }
    case "mesh": {
      defs.push(`<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${Math.round(w * 0.09)}"/></filter>`);
      body.push(`<rect width="100%" height="100%" fill="${mix(pal.primary, pal.deep, 0.35)}"/>`);
      const blobs = 4 + Math.floor(r() * 3);
      body.push(`<g filter="url(#b)">`);
      for (let i = 0; i < blobs; i++) body.push(`<circle cx="${Math.round(r() * w)}" cy="${Math.round(r() * h)}" r="${Math.round(w * (0.25 + r() * 0.3))}" fill="${pick([...colors, mix(pal.accent, "#ffffff", 0.3)])}" fill-opacity="${(0.55 + r() * 0.4).toFixed(2)}"/>`);
      body.push(`</g>`);
      break;
    }
    case "texture": {
      defs.push(`<linearGradient id="tl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>`);
      body.push(`<rect width="100%" height="100%" fill="${base}"/><rect width="100%" height="100%" fill="url(#tl)"/>`);
      for (let i = 0; i < 160; i++) {
        const x = r() * w;
        const y = r() * h;
        body.push(`<path d="M${x.toFixed(0)} ${y.toFixed(0)} q ${(r() * 80 - 40).toFixed(0)} ${(r() * 30 - 15).toFixed(0)} ${(r() * 160 - 80).toFixed(0)} ${(r() * 40 - 20).toFixed(0)}" stroke="${pick([pal.secondary, pal.primary])}" stroke-opacity=".14" stroke-width="${(1 + r() * 2.5).toFixed(1)}" fill="none"/>`);
      }
      defs.push(`<radialGradient id="v" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></radialGradient>`);
      body.push(`<rect width="100%" height="100%" fill="url(#v)"/>`);
      break;
    }
    case "shapes": {
      body.push(`<rect width="100%" height="100%" fill="${mix(pal.primary, pal.deep, 0.2)}"/>`);
      const n = 5 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const c = pick(colors);
        const s = Math.round(w * (0.18 + r() * 0.45));
        const x = Math.round(r() * w - s / 3);
        const y = Math.round(r() * h - s / 3);
        const op = (0.18 + r() * 0.35).toFixed(2);
        const t = r();
        if (t < 0.4) body.push(`<circle cx="${x}" cy="${y}" r="${s / 2}" fill="${c}" fill-opacity="${op}"/>`);
        else if (t < 0.7) body.push(`<rect x="${x}" y="${y}" width="${s}" height="${Math.round(s * (0.5 + r()))}" rx="${Math.round(s * 0.08)}" fill="${c}" fill-opacity="${op}" transform="rotate(${Math.round(r() * 40 - 20)} ${x + s / 2} ${y + s / 2})"/>`);
        else body.push(`<circle cx="${x}" cy="${y}" r="${s / 2}" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${Math.round(6 + r() * 18)}"/>`);
      }
      break;
    }
    case "bokeh": {
      defs.push(`<filter id="b"><feGaussianBlur stdDeviation="${Math.round(w * 0.012)}"/></filter>`);
      defs.push(`<radialGradient id="glow" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="${pal.primary}" stop-opacity=".55"/><stop offset="1" stop-color="${pal.deep}" stop-opacity="0"/></radialGradient>`);
      body.push(`<rect width="100%" height="100%" fill="${pal.deep}"/><rect width="100%" height="100%" fill="url(#glow)"/>`);
      body.push(`<g filter="url(#b)">`);
      const warm = mix(pal.accent, "#FFD9A0", 0.45);
      for (let i = 0; i < 46; i++) body.push(`<circle cx="${Math.round(r() * w)}" cy="${Math.round(r() * h * 0.8)}" r="${Math.round(w * (0.01 + r() * 0.05))}" fill="${pick([warm, pal.accent, "#FFF4E0", pal.secondary])}" fill-opacity="${(0.15 + r() * 0.5).toFixed(2)}"/>`);
      body.push(`</g>`);
      break;
    }
    case "lines": {
      body.push(`<rect width="100%" height="100%" fill="${mix(pal.deep, pal.primary, 0.4)}"/>`);
      const n = 26;
      const amp = h * (0.04 + r() * 0.05);
      const phase = r() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const y0 = (h / n) * i + h * 0.02;
        let d = `M 0 ${y0.toFixed(0)}`;
        for (let x = 0; x <= w; x += w / 12) d += ` L ${x.toFixed(0)} ${(y0 + Math.sin(x / w * Math.PI * 2 + phase + i * 0.22) * amp).toFixed(0)}`;
        body.push(`<path d="${d}" stroke="${i % 5 === 0 ? pal.accent : mix(pal.secondary, "#ffffff", 0.3)}" stroke-opacity="${i % 5 === 0 ? 0.45 : 0.16}" stroke-width="${i % 5 === 0 ? 3 : 1.5}" fill="none"/>`);
      }
      break;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs.join("")}</defs>${body.join("")}</svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return sharp(png).composite([{ input: await grain(w, h, kind === "texture" ? 26 : 14), blend: "over" }]).jpeg({ quality: 90 }).toBuffer();
}

/** Darken a hex towards black (for deep tones of the palette). */
export function deepen(hex: string, amount = 0.55) {
  const c = hexToRgb(hex);
  return rgbToHex({ r: c.r * (1 - amount), g: c.g * (1 - amount), b: c.b * (1 - amount) });
}
