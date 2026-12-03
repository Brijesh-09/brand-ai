import "server-only";
import { z } from "zod";
import { structured } from "@/lib/ai/llm";
import type { SlideCopy } from "@/lib/schemas";
import type { RecentDesign } from "./director";
import { W } from "./primitives";
import type { SlideResult } from "./render";
import type { DesignDirection } from "./spec";
import { themeById } from "./themes";
import type { Box, FormatSpec } from "./types";

const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h);
function overlap(a: Box, b: Box) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

/** Geometry QA from the boxes each composition reports. */
export function checkLayout(slide: SlideResult, fmt: FormatSpec, d: DesignDirection): { issues: string[]; safe: boolean } {
  const issues: string[] = [];
  const style = themeById(d.theme).style;
  const n = `Slide ${slide.index + 1}`;
  const text = slide.boxes.filter((b) => b.role === "text");
  const logo = slide.boxes.find((b) => b.role === "logo");
  const footer = slide.boxes.find((b) => b.role === "footer");
  const images = slide.boxes.filter((b) => b.role === "image");
  let safe = true;

  for (const b of slide.boxes) {
    if (b.x < -1 || b.y < -1 || b.x + b.w > W + 1 || b.y + b.h > fmt.h + 1) {
      if (b.role !== "image") issues.push(`${n}: ${b.role} extends beyond the canvas`);
    }
  }
  for (const t of text) {
    if (t.x < 40 || t.x + t.w > W - 40) issues.push(`${n}: text outside the side margins`);
    if (fmt.chrome === "vertical" && (t.y < fmt.safe.top || t.y + t.h > fmt.h - fmt.safe.bottom)) {
      issues.push(`${n}: text inside Instagram's UI zone`);
      safe = false;
    }
    if (logo && overlap(t, logo) > 0.02 * area(t)) issues.push(`${n}: text overlaps the logo`);
    if (footer && overlap(t, footer) > 0.02 * area(t)) issues.push(`${n}: text overlaps the footer`);
    for (const im of images) if (!t.overImageAllowed && overlap(t, im) > 0.04 * area(t)) issues.push(`${n}: text overlaps a photo`);
    if (style.align === "center" && ["fullbleed", "frame", "typeonly", "editorial", "split"].includes(slide.composition)) {
      if (Math.abs(t.x + t.w / 2 - W / 2) > 4) issues.push(`${n}: centered text is off-center`);
    }
  }
  if (logo) {
    if (fmt.chrome === "vertical" && (logo.y < fmt.safe.top - 2 || logo.y + logo.h > fmt.h - fmt.safe.bottom + 2)) {
      issues.push(`${n}: logo inside Instagram's UI zone`);
      safe = false;
    }
  }
  return { issues, safe };
}

export function repetitionNote(d: DesignDirection, recent: RecentDesign[]) {
  const hits = recent.slice(0, 3).filter((r) => r.theme === d.theme && r.composition === d.composition).length;
  return hits ? `Same theme and layout as ${hits} of your last 3 designs.` : null;
}

const ShortenSchema = z.object({ items: z.array(z.object({ id: z.number().int(), text: z.string() })) });

type FixItem = { id: number; slide: number; field: "kicker" | "headline" | "body" | "bullet"; bulletIndex?: number; text: string; maxChars: number };

/**
 * Copy that had to be shortened to fit gets rewritten (not truncated) to the slot limit, in one
 * batched call. Returns corrected copy per slide index.
 */
export async function shortenCopy(d: DesignDirection, results: SlideResult[], user?: string): Promise<{ copy: Record<number, SlideCopy>; fixed: string[] }> {
  const theme = themeById(d.theme);
  const limit = (k: string) => theme.text.find((t) => t.key === k)?.maxChars ?? 60;
  const items: FixItem[] = [];
  for (const r of results) {
    const s = d.slides[r.index];
    for (const f of r.report.truncated) {
      if (f === "headline" || f === "block overflow") items.push({ id: items.length, slide: r.index, field: "headline", text: s.headline, maxChars: Math.min(limit("headline"), Math.round(s.headline.length * 0.75)) });
      if ((f === "body" || f === "block overflow") && s.body) items.push({ id: items.length, slide: r.index, field: "body", text: s.body, maxChars: Math.min(limit("body"), Math.round(s.body.length * 0.7)) });
      if (f === "kicker" && s.kicker) items.push({ id: items.length, slide: r.index, field: "kicker", text: s.kicker, maxChars: Math.min(limit("kicker"), Math.round(s.kicker.length * 0.7)) });
      const m = f.match(/^bullet (\d)$/);
      if (m && s.bullets) {
        const bi = Number(m[1]) - 1;
        items.push({ id: items.length, slide: r.index, field: "bullet", bulletIndex: bi, text: s.bullets[bi], maxChars: Math.round(s.bullets[bi].length * 0.7) });
      }
    }
  }
  const unique = items.filter((it, i) => items.findIndex((o) => o.slide === it.slide && o.field === it.field && o.bulletIndex === it.bulletIndex) === i);
  if (!unique.length) return { copy: {}, fixed: [] };
  const res = await structured({
    schema: ShortenSchema,
    name: "copy_fit",
    tier: "fast",
    user,
    system: "You are a copy editor fitting text into a fixed design. Rewrite each item to at most its character limit while keeping the meaning, tone and any brand or product names. Never just cut words mid-thought; rephrase. No trailing ellipsis.",
    input: JSON.stringify(unique.map((u) => ({ id: u.id, field: u.field, limit: u.maxChars, text: u.text }))),
  });
  const copy: Record<number, SlideCopy> = {};
  const fixed: string[] = [];
  for (const it of unique) {
    const out = res.items.find((x) => x.id === it.id)?.text?.trim();
    if (!out || out.length > it.maxChars + 8) continue;
    const base = copy[it.slide] ?? { ...d.slides[it.slide] };
    if (it.field === "bullet" && base.bullets && it.bulletIndex !== undefined) base.bullets = base.bullets.map((b, i) => (i === it.bulletIndex ? out : b));
    else if (it.field !== "bullet") base[it.field] = out;
    copy[it.slide] = base;
    fixed.push(`Slide ${it.slide + 1}: ${it.field} rewritten to fit`);
  }
  return { copy, fixed };
}
