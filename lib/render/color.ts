export type RGB = { r: number; g: number; b: number };

export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return { r: Number.parseInt(h.slice(0, 2), 16), g: Number.parseInt(h.slice(2, 4), 16), b: Number.parseInt(h.slice(4, 6), 16) };
}

export function rgbToHex({ r, g, b }: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function luminance(c: string | RGB): number {
  const { r, g, b } = typeof c === "string" ? hexToRgb(c) : c;
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: string | RGB, b: string | RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export const isDark = (hex: string) => luminance(hex) < 0.22;

/** First candidate that reaches the contrast ratio against bg, else black/white, whichever is better. */
export function readableOn(bg: string, candidates: string[], min = 4.5): string {
  for (const c of candidates) if (contrast(c, bg) >= min) return c;
  return contrast("#FFFFFF", bg) >= contrast("#111111", bg) ? "#FFFFFF" : "#111111";
}

/** Darken a color until it reaches a target luminance (keeps hue). */
export function deepen(hex: string, maxLum = 0.035): string {
  let c = hex;
  for (let i = 0; i < 20 && luminance(c) > maxLum; i++) c = mix(c, "#000000", 0.15);
  return c;
}

export function tint(hex: string, minLum = 0.85): string {
  let c = hex;
  for (let i = 0; i < 25 && luminance(c) < minLum; i++) c = mix(c, "#FFFFFF", 0.15);
  return c;
}
