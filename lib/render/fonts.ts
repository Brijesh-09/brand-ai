import "server-only";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as opentype from "opentype.js";

export type LoadedFont = { family: string; weight: number; data: ArrayBuffer; font: opentype.Font };

const memory = new Map<string, Promise<LoadedFont | null>>();
const cacheDir = path.join(os.tmpdir(), "brand-studio-fonts");

const FALLBACK_SANS = "Inter";
const FALLBACK_SERIF = "Playfair Display";

const SERIF_HINT = /serif|garamond|playfair|lora|merriweather|baskerville|caslon|didot|bodoni|georgia|times|libre|crimson|cormorant|fraunces|dm serif|spectral|prata|marcellus/i;

function slug(family: string, weight: number) {
  return `${family.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${weight}`;
}

async function fetchGoogleTtf(family: string, weight: number): Promise<ArrayBuffer | null> {
  const fam = encodeURIComponent(family.trim()).replace(/%20/g, "+");
  const res = await fetch(`https://fonts.googleapis.com/css2?family=${fam}:wght@${weight}&display=swap`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const css = await res.text();
  // Prefer the latin subset (last block) when several unicode ranges are returned.
  const urls = [...css.matchAll(/src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)\s*format\('(truetype|opentype)'\)/g)].map((m) => m[1]);
  const url = urls.at(-1);
  if (!url) return null;
  const font = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!font.ok) return null;
  return await font.arrayBuffer();
}

async function load(family: string, weight: number): Promise<LoadedFont | null> {
  const file = path.join(cacheDir, `${slug(family, weight)}.ttf`);
  let data: ArrayBuffer | null = null;
  try {
    const buf = await fs.readFile(file);
    data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  } catch {
    data = await fetchGoogleTtf(family, weight).catch(() => null);
    if (data) {
      await fs.mkdir(cacheDir, { recursive: true }).catch(() => {});
      await fs.writeFile(file, Buffer.from(data)).catch(() => {});
    }
  }
  if (!data) return null;
  try {
    return { family, weight, data, font: opentype.parse(data) };
  } catch {
    return null;
  }
}

/** Load a Google Font at a weight (cached in memory and on disk). Returns null if unavailable. */
export function loadFont(family: string, weight: number): Promise<LoadedFont | null> {
  const key = slug(family, weight);
  let p = memory.get(key);
  if (!p) {
    p = load(family, weight);
    memory.set(key, p);
    p.then((v) => {
      if (!v) memory.delete(key);
    });
  }
  return p;
}

/** Resolve a usable font: requested weight → nearby weights → fallback family. */
export async function resolveFont(family: string | null | undefined, weight: number): Promise<LoadedFont> {
  const fam = (family || "").trim();
  const tries: [string, number][] = [];
  if (fam) for (const w of [weight, weight >= 600 ? 700 : 400, 600, 400]) tries.push([fam, w]);
  const fallback = SERIF_HINT.test(fam) ? FALLBACK_SERIF : FALLBACK_SANS;
  tries.push([fallback, weight], [fallback, weight >= 600 ? 700 : 400], [FALLBACK_SANS, 400]);
  for (const [f, w] of tries) {
    const font = await loadFont(f, w);
    if (font) return font;
  }
  throw new Error("No fonts could be loaded (Google Fonts unreachable).");
}

/** True when the family is available on Google Fonts. */
export async function isGoogleFont(family: string): Promise<boolean> {
  if (!family.trim()) return false;
  return !!(await loadFont(family, 400)) || !!(await loadFont(family, 700));
}

/** Width in pixels of a string rendered with a font. */
export function measure(font: LoadedFont, text: string, size: number, letterSpacing = 0): number {
  // Manual glyph walk: opentype's shaping path throws on some GSUB tables.
  const f = font.font;
  const scale = size / f.unitsPerEm;
  let width = 0;
  let prev: opentype.Glyph | null = null;
  let count = 0;
  for (const ch of text) {
    const g = f.charToGlyph(ch);
    width += (g.advanceWidth ?? 0) * scale;
    if (prev) {
      try {
        width += f.getKerningValue(prev, g) * scale;
      } catch {}
    }
    prev = g;
    count++;
  }
  return width + Math.max(0, count - 1) * letterSpacing;
}
