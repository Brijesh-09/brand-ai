import "server-only";
import { measure, type LoadedFont } from "./fonts";

export type FittedText = {
  lines: string[];
  size: number;
  lineHeight: number;
  height: number;
  width: number;
  truncated: boolean;
};

/** Remove characters the font cannot draw (emoji etc.) so nothing renders as tofu boxes. */
export function sanitizeForFont(font: LoadedFont, text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    if (/\s/.test(ch)) {
      out += " ";
      continue;
    }
    if (font.font.charToGlyphIndex(ch) > 0) out += ch;
    else if (/[‘’]/.test(ch)) out += "'";
    else if (/[“”]/.test(ch)) out += '"';
    else if (/[–—]/.test(ch)) out += "-";
  }
  return out.replace(/\s+/g, " ").trim();
}

function wrap(font: LoadedFont, text: string, size: number, maxWidth: number, letterSpacing: number): string[] | null {
  const words = text.split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (measure(font, word, size, letterSpacing) > maxWidth) return null; // a single word does not fit
    const candidate = current ? `${current} ${word}` : word;
    if (measure(font, candidate, size, letterSpacing) <= maxWidth) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Avoid a single short word on the last line when the previous line can spare one. */
function balance(font: LoadedFont, lines: string[], size: number, maxWidth: number, ls: number) {
  if (lines.length < 2) return lines;
  const last = lines[lines.length - 1];
  if (last.split(" ").length > 1) return lines;
  const prev = lines[lines.length - 2].split(" ");
  if (prev.length < 3) return lines;
  const moved = prev.pop()!;
  const newLast = `${moved} ${last}`;
  if (measure(font, newLast, size, ls) > maxWidth) return lines;
  return [...lines.slice(0, -2), prev.join(" "), newLast];
}

/**
 * Find the largest font size where text wraps into maxLines within maxWidth (and maxHeight).
 * Lines are measured with the actual font file used for rendering, so the result is exact.
 */
export function fitText(
  font: LoadedFont,
  raw: string,
  opts: { maxWidth: number; maxLines: number; maxSize: number; minSize: number; lineHeight?: number; maxHeight?: number; letterSpacing?: number; uppercase?: boolean },
): FittedText {
  const lh = opts.lineHeight ?? 1.1;
  const ls = opts.letterSpacing ?? 0;
  let text = sanitizeForFont(font, raw);
  if (opts.uppercase) text = text.toUpperCase();
  if (!text) return { lines: [], size: opts.minSize, lineHeight: lh, height: 0, width: 0, truncated: false };

  for (let size = opts.maxSize; size >= opts.minSize; size -= 2) {
    const lines = wrap(font, text, size, opts.maxWidth, ls);
    if (!lines || lines.length > opts.maxLines) continue;
    const height = Math.ceil(lines.length * size * lh);
    if (opts.maxHeight && height > opts.maxHeight) continue;
    const balanced = balance(font, lines, size, opts.maxWidth, ls);
    return {
      lines: balanced,
      size,
      lineHeight: lh,
      height,
      width: Math.max(...balanced.map((l) => measure(font, l, size, ls))),
      truncated: false,
    };
  }

  // Could not fit: hard-wrap at min size and truncate with an ellipsis (reported as a warning).
  const size = opts.minSize;
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const cand = current ? `${current} ${w}` : w;
    if (measure(font, cand, size, ls) <= opts.maxWidth) current = cand;
    else {
      if (current) lines.push(current);
      current = w;
      while (measure(font, current, size, ls) > opts.maxWidth && current.length > 1) current = current.slice(0, -1);
    }
    if (lines.length >= opts.maxLines) break;
  }
  if (lines.length < opts.maxLines && current) lines.push(current);
  const kept = lines.slice(0, opts.maxLines);
  let last = kept[kept.length - 1] ?? "";
  while (last && measure(font, `${last}…`, size, ls) > opts.maxWidth) last = last.slice(0, -1);
  kept[kept.length - 1] = `${last.trimEnd()}…`;
  return {
    lines: kept,
    size,
    lineHeight: lh,
    height: Math.ceil(kept.length * size * lh),
    width: opts.maxWidth,
    truncated: true,
  };
}
