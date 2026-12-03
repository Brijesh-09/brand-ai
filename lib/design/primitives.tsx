import "server-only";
import type { ReactNode } from "react";
import type { SlideCopy } from "@/lib/schemas";
import { contrast, deepen, isDark, mix, readableOn, rgba, tint } from "@/lib/render/color";
import type { LoadedFont } from "@/lib/render/fonts";
import { fitText, sanitizeForFont, type FittedText } from "@/lib/render/text";
import type { Decor, FormatSpec, Surface, ThemeStyle } from "./types";

export const W = 1080;

export type DesignFonts = { heading: LoadedFont; headingWeight: number; body: LoadedFont; bodyBold: LoadedFont };
export type BrandColors = { primary: string; secondary: string; accent: string; background: string; text: string };

/** Colors a composition paints with, derived from the brand palette and the chosen surface. */
export type Palette = {
  surface: Surface;
  bg: string;
  text: string;
  muted: string;
  accent: string;
  fill: string;
  fillText: string;
  primary: string;
  secondary: string;
  deep: string;
  card: string;
  cardText: string;
  cardMuted: string;
  cardAccent: string;
  line: string;
};

export function buildPalette(colors: BrandColors, surface: Surface): Palette {
  const deep = deepen(colors.primary);
  let bg: string;
  if (surface === "brand") bg = colors.primary;
  else if (surface === "dark") bg = deep;
  else if (surface === "paper") bg = mix(isDark(colors.background) ? "#F6F2EA" : colors.background, "#EFE8DC", 0.45);
  else bg = isDark(colors.background) ? tint(colors.primary, 0.9) : colors.background;

  const text = readableOn(bg, [colors.text, "#141414", "#FFFFFF", colors.background], 4.5);
  const mutedCandidate = mix(text, bg, 0.3);
  const muted = contrast(mutedCandidate, bg) >= 4.5 ? mutedCandidate : text;
  const accent = readableOn(bg, [colors.accent, colors.secondary, colors.primary, tint(colors.accent, 0.6)], 3);
  const fills = [colors.accent, colors.secondary, colors.primary].filter((c) => contrast(c, bg) >= 1.6);
  const fill = fills[0] ?? (isDark(bg) ? "#FFFFFF" : "#141414");
  const fillText = readableOn(fill, ["#FFFFFF", "#141414", colors.background, colors.text], 4.5);
  const card = surface === "dark" ? mix(deep, "#FFFFFF", 0.07) : "#FFFFFF";
  const cardText = readableOn(card, [colors.text, "#141414", "#FFFFFF"], 4.5);
  const cardMutedCandidate = mix(cardText, card, 0.3);
  const cardMuted = contrast(cardMutedCandidate, card) >= 4.5 ? cardMutedCandidate : cardText;
  const cardAccent = readableOn(card, [colors.primary, colors.accent, colors.secondary], 3);
  return { surface, bg, text, muted, accent, fill, fillText, primary: colors.primary, secondary: colors.secondary, deep, card, cardText, cardMuted, cardAccent, line: rgba(text.startsWith("#") ? text : "#000000", 0.16) };
}

export type BlockColors = { text: string; muted: string; accent: string; fill: string; fillText: string; bg: string };

export const onBg = (p: Palette): BlockColors => ({ text: p.text, muted: p.muted, accent: p.accent, fill: p.fill, fillText: p.fillText, bg: p.bg });
export const onCard = (p: Palette): BlockColors => {
  const fill = contrast(p.fill, p.card) < 1.4 ? p.primary : p.fill;
  return { text: p.cardText, muted: p.cardMuted, accent: p.cardAccent, fill, fillText: readableOn(fill, ["#FFFFFF", "#141414"]), bg: p.card };
};

// ---------------------------------------------------------------------------

export function Lines({ fit, font, color, weight, letterSpacing = 0, align = "left" }: { fit: FittedText; font: string; color: string; weight: number; letterSpacing?: number; align?: "left" | "center" }) {
  const lh = Math.round(fit.size * fit.lineHeight);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" }}>
      {fit.lines.map((line, i) => (
        <div key={i} style={{ display: "flex", fontFamily: font, fontWeight: weight, fontSize: fit.size, lineHeight: `${lh}px`, height: lh, color, letterSpacing, whiteSpace: "nowrap" }}>
          {line}
        </div>
      ))}
    </div>
  );
}

export function Img({ src, w, h, radius = 0, style = {} }: { src: string; w: number; h: number; radius?: number | string; style?: Record<string, unknown> }) {
  return <img src={src} width={w} height={h} style={{ width: w, height: h, objectFit: "cover", borderRadius: radius, ...style }} />;
}

export type SlideReport = { truncated: string[]; pairs: { fg: string; bg: string; label: string }[] };

export type BlockInput = {
  copy: SlideCopy;
  index: number;
  fonts: DesignFonts;
  style: ThemeStyle;
  width: number;
  maxHeight: number;
  colors: BlockColors;
  headline: { max: number; min: number; lines: number };
  align?: "left" | "center";
  kicker?: ThemeStyle["kicker"];
};

/**
 * Theme-aware copy block: kicker, stat, headline, body, bullets. Text is measured with the real
 * font files and shrunk until the block fits; anything that still cannot fit is reported.
 */
export function contentBlock(b: BlockInput): { el: ReactNode; height: number; report: SlideReport } {
  const { copy, fonts: f, style } = b;
  const align = b.align ?? style.align;
  const kickerStyle = b.kicker ?? style.kicker;
  const upper = style.headline.case === "upper";
  const hw = f.headingWeight;
  let hMax = Math.round(b.headline.max * style.headline.scale);
  const hMin = b.headline.min;
  let bodyMax = Math.round(38 * style.body.scale);

  for (let attempt = 0; attempt < 16; attempt++) {
    const gap = Math.round(hMax * 0.3);
    const parts: { el: ReactNode; h: number }[] = [];
    const truncated: string[] = [];

    const kickerText = kickerStyle === "number" ? `${String(b.index + 1).padStart(2, "0")}${copy.kicker ? `  ·  ${copy.kicker}` : ""}` : copy.kicker;
    if (kickerText && kickerStyle !== "none") {
      const boxed = kickerStyle === "pill" || kickerStyle === "tag";
      const k = fitText(f.bodyBold, kickerText, { maxWidth: b.width - (boxed ? 48 : 0), maxLines: 1, maxSize: 25, minSize: 19, letterSpacing: 3, uppercase: true });
      if (k.truncated) truncated.push("kicker");
      const inner = <Lines fit={k} font="Body" weight={700} color={boxed ? b.colors.fillText : b.colors.accent} letterSpacing={3} />;
      let el: ReactNode;
      if (kickerStyle === "pill") el = <div style={{ display: "flex", padding: "10px 22px", borderRadius: 999, backgroundColor: b.colors.fill }}>{inner}</div>;
      else if (kickerStyle === "tag") el = <div style={{ display: "flex", padding: "10px 18px", backgroundColor: b.colors.fill }}>{inner}</div>;
      else
        el = (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {align === "left" && kickerStyle === "label" ? <div style={{ display: "flex", width: 40, height: 3, backgroundColor: b.colors.accent }} /> : null}
            {inner}
          </div>
        );
      parts.push({ el, h: k.height + (boxed ? 20 : 0) });
    }

    if (copy.role === "stat" && copy.stat) {
      const st = fitText(f.heading, copy.stat, { maxWidth: b.width, maxLines: 1, maxSize: Math.round(hMax * 2.1), minSize: 80, lineHeight: 1 });
      if (st.truncated) truncated.push("stat");
      parts.push({ el: <Lines fit={st} font="Heading" weight={hw} color={b.colors.accent} align={align} />, h: st.height });
    }

    const track = style.headline.tracking;
    const hl = fitText(f.heading, copy.headline, {
      maxWidth: b.width,
      maxLines: b.headline.lines,
      maxSize: copy.role === "stat" ? Math.round(hMax * 0.62) : hMax,
      minSize: hMin,
      lineHeight: style.headline.lineHeight,
      letterSpacing: track,
      uppercase: upper,
    });
    if (hl.truncated) truncated.push("headline");
    parts.push({ el: <Lines fit={hl} font="Heading" weight={hw} color={b.colors.text} letterSpacing={track} align={align} />, h: hl.height });

    if (copy.role === "quote") parts.push({ el: <div style={{ display: "flex", width: 88, height: 6, backgroundColor: b.colors.accent }} />, h: 6 });

    if (copy.body) {
      const bd = fitText(f.body, copy.body, { maxWidth: b.width, maxLines: 4, maxSize: bodyMax, minSize: 25, lineHeight: 1.34 });
      if (bd.truncated) truncated.push("body");
      parts.push({ el: <Lines fit={bd} font="Body" weight={400} color={b.colors.muted} align={align} />, h: bd.height });
    }

    if (copy.bullets?.length) {
      const items = copy.bullets.slice(0, 4).map((item, i) => {
        const bf = fitText(f.bodyBold, item, { maxWidth: b.width - 86, maxLines: 2, maxSize: Math.min(bodyMax + 2, 40), minSize: 25, lineHeight: 1.22 });
        if (bf.truncated) truncated.push(`bullet ${i + 1}`);
        return { bf, i };
      });
      parts.push({
        el: (
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            {items.map(({ bf, i }) => (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 24 }}>
                <div style={{ display: "flex", width: 58, height: 58, borderRadius: style.radius > 0 ? 29 : 0, backgroundColor: b.colors.fill, alignItems: "center", justifyContent: "center", fontFamily: "Body", fontWeight: 700, fontSize: 26, color: b.colors.fillText, flexShrink: 0 }}>
                  {String(i + 1)}
                </div>
                <div style={{ display: "flex", paddingTop: Math.max(0, Math.round((58 - bf.size * bf.lineHeight) / 2)) }}>
                  <Lines fit={bf} font="Body" weight={700} color={b.colors.text} />
                </div>
              </div>
            ))}
          </div>
        ),
        h: items.reduce((n, { bf }) => n + Math.max(58, bf.height), 0) + 22 * (items.length - 1),
      });
    }

    const height = parts.reduce((n, p) => n + p.h, 0) + gap * (parts.length - 1);
    const fits = height <= b.maxHeight;
    if (fits || attempt === 15 || (hMax <= hMin && bodyMax <= 25)) {
      if (!fits) truncated.push("block overflow");
      const report: SlideReport = { truncated, pairs: [{ fg: b.colors.text, bg: b.colors.bg, label: "headline" }] };
      if (copy.body) report.pairs.push({ fg: b.colors.muted, bg: b.colors.bg, label: "body" });
      if (copy.bullets?.length || ((kickerStyle === "pill" || kickerStyle === "tag") && kickerText)) report.pairs.push({ fg: b.colors.fillText, bg: b.colors.fill, label: "label" });
      return {
        el: (
          <div style={{ display: "flex", flexDirection: "column", gap, width: b.width, alignItems: align === "center" ? "center" : "flex-start" }}>
            {parts.map((p, i) => (
              <div key={i} style={{ display: "flex" }}>
                {p.el}
              </div>
            ))}
          </div>
        ),
        height,
        report,
      };
    }
    hMax = Math.max(hMin, hMax - 8);
    bodyMax = Math.max(25, bodyMax - 2);
  }
  throw new Error("unreachable");
}

// ---------------------------------------------------------------------------
// Logo, footer, counter

export type LogoAsset = { src: string; w: number; h: number; luminance: number };

export function logoSize(logo: LogoAsset | null, brandName: string, max = { w: 220, h: 70 }) {
  if (!logo) return { w: Math.min(420, 22 + brandName.length * 19), h: 44 };
  const scale = Math.min(max.w / logo.w, max.h / logo.h, 1.6);
  return { w: Math.round(logo.w * scale), h: Math.round(logo.h * scale) };
}

export function LogoMark({ logo, brandName, fonts, onDark, overPhoto = false, max = { w: 220, h: 70 } }: { logo: LogoAsset | null; brandName: string; fonts: DesignFonts; onDark: boolean; overPhoto?: boolean; max?: { w: number; h: number } }) {
  if (!logo) {
    const name = sanitizeForFont(fonts.heading, brandName);
    if (overPhoto) {
      return <div style={{ display: "flex", padding: "11px 20px", borderRadius: 16, backgroundColor: "rgba(255,255,255,0.94)", fontFamily: "Heading", fontWeight: fonts.headingWeight, fontSize: 30, color: "#141414", letterSpacing: -0.5 }}>{name}</div>;
    }
    return <div style={{ display: "flex", fontFamily: "Heading", fontWeight: fonts.headingWeight, fontSize: 32, color: onDark ? "#FFFFFF" : "#141414", letterSpacing: -0.5 }}>{name}</div>;
  }
  const { w, h } = logoSize(logo, brandName, max);
  const needsChip = onDark || overPhoto ? logo.luminance < 0.45 : logo.luminance > 0.75;
  const img = <img src={logo.src} width={w} height={h} style={{ width: w, height: h }} />;
  if (!needsChip) return img;
  return <div style={{ display: "flex", padding: "12px 18px", borderRadius: 16, backgroundColor: logo.luminance < 0.45 ? "rgba(255,255,255,0.94)" : "rgba(20,20,20,0.88)" }}>{img}</div>;
}

export function Counter({ index, total, chrome, color }: { index: number; total: number; chrome: FormatSpec["chrome"]; color: string }) {
  if (total <= 1 || chrome === "vertical") return null;
  const c = color.startsWith("#") ? color : "#FFFFFF";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} style={{ display: "flex", width: i === index ? 30 : 9, height: 9, borderRadius: 5, backgroundColor: i === index ? c : rgba(c, 0.35) }} />
      ))}
    </div>
  );
}

export function Footer({ handle, fonts, width, color, swipe }: { handle: string | null; fonts: DesignFonts; width: number; color: string; swipe: boolean }) {
  const h = handle ? sanitizeForFont(fonts.body, handle) : "";
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width }}>
      <div style={{ display: "flex", fontFamily: "Body", fontWeight: 700, fontSize: 23, color, letterSpacing: 0.5 }}>{h}</div>
      {swipe ? <div style={{ display: "flex", fontFamily: "Body", fontWeight: 700, fontSize: 23, color, letterSpacing: 2 }}>{"SWIPE  " + (fonts.body.font.charToGlyphIndex("→") > 0 ? "→" : ">")}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Decoration (background layer only)

export function Decoration({ decor, p, h, safeTop }: { decor: Decor; p: Palette; h: number; safeTop: number }): ReactNode {
  const dark = isDark(p.bg);
  const shape = dark ? mix(p.bg, "#FFFFFF", 0.09) : mix(p.bg, "#000000", 0.06);
  const acc = p.accent.startsWith("#") ? p.accent : "#888888";
  switch (decor) {
    case "circles":
      return (
        <>
          <div style={{ display: "flex", position: "absolute", top: -260 + safeTop, right: -260, width: 820, height: 820, borderRadius: 410, backgroundColor: shape }} />
          <div style={{ display: "flex", position: "absolute", bottom: -300, right: -300, width: 480, height: 480, borderRadius: 240, border: `26px solid ${rgba(acc, 0.28)}` }} />
        </>
      );
    case "corner":
      return <div style={{ display: "flex", position: "absolute", top: 0, right: 0, width: 220, height: 220, borderBottomLeftRadius: 220, backgroundColor: rgba(acc, 0.22) }} />;
    case "blob":
      return <div style={{ display: "flex", position: "absolute", bottom: -h * 0.18, left: -220, width: 900, height: 900, borderRadius: 450, backgroundColor: rgba(acc, dark ? 0.16 : 0.18) }} />;
    case "grid": {
      const lines: ReactNode[] = [];
      for (let x = 120; x < W; x += 120) lines.push(<div key={`v${x}`} style={{ display: "flex", position: "absolute", top: 0, left: x, width: 1, height: h, backgroundColor: rgba(dark ? "#FFFFFF" : "#000000", 0.05) }} />);
      for (let y = 120; y < h; y += 120) lines.push(<div key={`h${y}`} style={{ display: "flex", position: "absolute", left: 0, top: y, height: 1, width: W, backgroundColor: rgba(dark ? "#FFFFFF" : "#000000", 0.05) }} />);
      lines.push(<div key="glow" style={{ display: "flex", position: "absolute", top: -300 + safeTop, right: -200, width: 760, height: 760, borderRadius: 380, backgroundColor: rgba(acc, 0.14) }} />);
      return <>{lines}</>;
    }
    default:
      return null;
  }
}
