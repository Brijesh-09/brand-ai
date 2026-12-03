import "server-only";
import type { ReactNode } from "react";
import type { LayoutFamily, SlideCopy } from "@/lib/schemas";
import { contrast, deepen, hexToRgb, isDark, mix, readableOn, rgba, tint } from "./color";
import type { LoadedFont } from "./fonts";
import { fitText, sanitizeForFont, type FittedText } from "./text";

export const W = 1080;
export const H = 1350;
const PAD = 84;

export type Fonts = { heading: LoadedFont; body: LoadedFont; bodyBold: LoadedFont };

export type Theme = {
  tone: "brand" | "light" | "dark";
  bg: string;
  text: string;
  muted: string;
  accent: string; // accent used as text/graphics on bg
  fill: string; // pill/button fill
  fillText: string;
  primary: string;
  secondary: string;
  deep: string;
  surface: string;
  surfaceText: string;
  surfaceMuted: string;
  surfaceAccent: string;
};

export type BrandColors = { primary: string; secondary: string; accent: string; background: string; text: string };

export function buildTheme(colors: BrandColors, tone: Theme["tone"]): Theme {
  const deep = deepen(colors.primary);
  let bg: string;
  if (tone === "brand") bg = colors.primary;
  else if (tone === "dark") bg = deep;
  else bg = isDark(colors.background) ? tint(colors.primary, 0.88) : colors.background;

  const text = readableOn(bg, [colors.text, "#111111", "#FFFFFF", colors.background], 4.5);
  const muted = contrast(mix(text, bg, 0.28), bg) >= 4.5 ? mix(text, bg, 0.28) : text;
  const accent = readableOn(bg, [colors.accent, colors.secondary, colors.primary, tint(colors.accent, 0.6)], 3);
  const fillCandidates = [colors.accent, colors.secondary, colors.primary].filter((c) => contrast(c, bg) >= 1.6);
  const fill = fillCandidates[0] ?? (isDark(bg) ? "#FFFFFF" : "#111111");
  const fillText = readableOn(fill, ["#FFFFFF", "#111111", colors.background, colors.text], 4.5);
  const surface = tone === "dark" ? mix(deep, "#FFFFFF", 0.07) : "#FFFFFF";
  const surfaceText = readableOn(surface, [colors.text, "#111111", "#FFFFFF"], 4.5);
  const surfaceMuted = contrast(mix(surfaceText, surface, 0.3), surface) >= 4.5 ? mix(surfaceText, surface, 0.3) : surfaceText;
  const surfaceAccent = readableOn(surface, [colors.primary, colors.accent, colors.secondary], 3);
  return { tone, bg, text, muted, accent, fill, fillText, primary: colors.primary, secondary: colors.secondary, deep, surface, surfaceText, surfaceMuted, surfaceAccent };
}

/** Photo box per layout. Taller canvases (9:16) give the extra height mostly to imagery. */
export function imageBox(layout: LayoutFamily, h: number = H): { w: number; h: number } {
  const extra = Math.max(0, h - H);
  switch (layout) {
    case "immersive":
      return { w: W, h };
    case "split":
      return { w: W, h: 700 + Math.round(extra * 0.5) };
    case "editorial":
      return { w: W - PAD * 2, h: 500 + Math.round(extra * 0.15) };
    case "bold":
      return extra > 0 ? { w: 480, h: 480 } : { w: 400, h: 400 };
    case "card":
      return { w: W - 144, h: 540 + Math.round(extra * 0.4) };
  }
}

/** Back-compat: 4:5 boxes. */
export const IMAGE_BOX: Record<LayoutFamily, { w: number; h: number }> = {
  immersive: imageBox("immersive"),
  split: imageBox("split"),
  editorial: imageBox("editorial"),
  bold: imageBox("bold"),
  card: imageBox("card"),
};

/** full = finished design; background/text = separate layers for motion (reels). */
export type RenderLayer = "full" | "background" | "text";

export type SlideInput = {
  layout: LayoutFamily;
  theme: Theme;
  fonts: Fonts;
  copy: SlideCopy;
  cta: string | null;
  index: number;
  total: number;
  image: string | null; // data URL cropped to IMAGE_BOX
  backdrop: string | null; // blurred full-size data URL (for carousel consistency)
  scrimAlpha: number; // immersive only
  logo: { src: string; w: number; h: number; luminance: number } | null;
  brandName: string;
  handle: string | null;
  /** Canvas height (1350 for 4:5 posts, 1920 for 9:16 stories/reels). */
  h?: number;
  /** Space kept clear of Instagram's own UI at the top/bottom (stories & reels). */
  safe?: { top: number; bottom: number };
  layer?: RenderLayer;
  /** carousel shows a slide counter and "swipe"; reels/stories never do. */
  chrome?: "post" | "carousel" | "vertical";
};

export type TextPair = { fg: string; bg: string; label: string };
export type SlideReport = { truncated: string[]; pairs: TextPair[] };

type Colors = { text: string; muted: string; accent: string; fill: string; fillText: string; bg: string };

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

function Lines({ fit, font, color, weight, letterSpacing = 0, align = "left" }: { fit: FittedText; font: string; color: string; weight: number; letterSpacing?: number; align?: "left" | "center" }) {
  const lh = Math.round(fit.size * fit.lineHeight);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" }}>
      {fit.lines.map((line, i) => (
        <div
          key={i}
          style={{ display: "flex", fontFamily: font, fontWeight: weight, fontSize: fit.size, lineHeight: `${lh}px`, height: lh, color, letterSpacing, whiteSpace: "nowrap" }}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

function LogoMark({ s, onDark, overPhoto = false, max = { w: 220, h: 72 } }: { s: SlideInput; onDark: boolean; overPhoto?: boolean; max?: { w: number; h: number } }) {
  if (!s.logo) {
    const name = sanitizeForFont(s.fonts.heading, s.brandName);
    // A text wordmark over an unscrimmed photo can't rely on the photo's brightness: give it a chip.
    if (overPhoto) {
      return (
        <div style={{ display: "flex", padding: "12px 22px", borderRadius: 18, backgroundColor: "rgba(255,255,255,0.94)", fontFamily: "Heading", fontWeight: 800, fontSize: 30, color: "#111111", letterSpacing: -0.5 }}>
          {name}
        </div>
      );
    }
    return (
      <div style={{ display: "flex", fontFamily: "Heading", fontWeight: 800, fontSize: 34, color: onDark ? "#FFFFFF" : "#111111", letterSpacing: -0.5 }}>
        {name}
      </div>
    );
  }
  const scale = Math.min(max.w / s.logo.w, max.h / s.logo.h, 1.6);
  const w = Math.round(s.logo.w * scale);
  const h = Math.round(s.logo.h * scale);
  const needsChip = onDark ? s.logo.luminance < 0.45 : s.logo.luminance > 0.75;
  const img = <img src={s.logo.src} width={w} height={h} style={{ width: w, height: h }} />;
  if (!needsChip) return img;
  return (
    <div style={{ display: "flex", padding: "14px 20px", borderRadius: 18, backgroundColor: s.logo.luminance < 0.45 ? "rgba(255,255,255,0.94)" : "rgba(17,17,17,0.88)" }}>
      {img}
    </div>
  );
}

function Counter({ s, color }: { s: SlideInput; color: string }) {
  if (s.total <= 1 || s.chrome === "vertical") return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {Array.from({ length: s.total }).map((_, i) => (
        <div key={i} style={{ display: "flex", width: i === s.index ? 34 : 10, height: 10, borderRadius: 5, backgroundColor: i === s.index ? color : rgba(normalizeHex(color), 0.35) }} />
      ))}
    </div>
  );
}

function normalizeHex(c: string) {
  return c.startsWith("#") ? c : "#FFFFFF";
}

function Footer({ s, color, swipeColor }: { s: SlideInput; color: string; swipeColor?: string }) {
  const handle = s.handle ? sanitizeForFont(s.fonts.body, s.handle) : "";
  const showSwipe = s.total > 1 && s.index < s.total - 1 && s.chrome !== "vertical";
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: W - PAD * 2 }}>
      <div style={{ display: "flex", fontFamily: "Body", fontWeight: 600, fontSize: 24, color, letterSpacing: 0.5 }}>{handle}</div>
      {showSwipe ? (
        <div style={{ display: "flex", fontFamily: "Body", fontWeight: 600, fontSize: 24, color: swipeColor ?? color, letterSpacing: 2 }}>
          {"SWIPE  " + (s.fonts.body.font.charToGlyphIndex("→") > 0 ? "→" : ">")}
        </div>
      ) : null}
    </div>
  );
}

type BlockOpts = {
  width: number;
  maxHeight: number;
  colors: Colors;
  headline: { max: number; min: number; lines: number };
  align?: "left" | "center";
  kickerStyle?: "pill" | "label";
};

/**
 * Shared copy block (kicker, stat, headline, body, bullets). Designs never carry call-to-action
 * buttons: posts should read as content, not ads (any CTA lives in the caption). Shrinks type until everything
 * fits in maxHeight using exact font metrics, and records any truncation.
 */
function contentBlock(s: SlideInput, o: BlockOpts): { el: ReactNode; height: number; report: SlideReport } {
  const { copy } = s;
  const f = s.fonts;
  const report: SlideReport = { truncated: [], pairs: [] };
  const align = o.align ?? "left";

  let hMax = o.headline.max;
  let bodyMax = 38;
  for (let attempt = 0; attempt < 14; attempt++) {
    const gap = Math.round(hMax * 0.32);
    const parts: { el: ReactNode; h: number }[] = [];
    const truncated: string[] = [];

    if (copy.kicker) {
      const k = fitText(f.bodyBold, copy.kicker, { maxWidth: o.width - (o.kickerStyle === "pill" ? 48 : 0), maxLines: 1, maxSize: 26, minSize: 20, letterSpacing: 3, uppercase: true });
      if (k.truncated) truncated.push("kicker");
      const el =
        o.kickerStyle === "pill" ? (
          <div style={{ display: "flex", padding: "10px 24px", borderRadius: 999, backgroundColor: o.colors.fill }}>
            <Lines fit={k} font="Body" weight={700} color={o.colors.fillText} letterSpacing={3} />
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", width: 44, height: 4, backgroundColor: o.colors.accent, borderRadius: 2 }} />
            <Lines fit={k} font="Body" weight={700} color={o.colors.accent} letterSpacing={3} />
          </div>
        );
      parts.push({ el, h: k.height + (o.kickerStyle === "pill" ? 20 : 0) });
    }

    if (copy.role === "stat" && copy.stat) {
      const st = fitText(f.heading, copy.stat, { maxWidth: o.width, maxLines: 1, maxSize: Math.round(hMax * 2.1), minSize: 80, lineHeight: 1 });
      if (st.truncated) truncated.push("stat");
      parts.push({ el: <Lines fit={st} font="Heading" weight={800} color={o.colors.accent} align={align} />, h: st.height });
    }

    const hl = fitText(f.heading, copy.headline, { maxWidth: o.width, maxLines: o.headline.lines, maxSize: copy.role === "stat" ? Math.round(hMax * 0.62) : hMax, minSize: o.headline.min, lineHeight: 1.06, letterSpacing: -1 });
    if (hl.truncated) truncated.push("headline");
    parts.push({ el: <Lines fit={hl} font="Heading" weight={800} color={o.colors.text} letterSpacing={-1} align={align} />, h: hl.height });

    if (copy.role === "quote") {
      // accent rule under quotes for emphasis
      parts.push({ el: <div style={{ display: "flex", width: 96, height: 8, borderRadius: 4, backgroundColor: o.colors.accent }} />, h: 8 });
    }

    if (copy.body) {
      const b = fitText(f.body, copy.body, { maxWidth: o.width, maxLines: 4, maxSize: bodyMax, minSize: 26, lineHeight: 1.32 });
      if (b.truncated) truncated.push("body");
      parts.push({ el: <Lines fit={b} font="Body" weight={400} color={o.colors.muted} align={align} />, h: b.height });
    }

    if (copy.bullets?.length) {
      const items = copy.bullets.slice(0, 4).map((item, i) => {
        const bf = fitText(f.bodyBold, item, { maxWidth: o.width - 86, maxLines: 2, maxSize: Math.min(bodyMax + 2, 40), minSize: 26, lineHeight: 1.22 });
        if (bf.truncated) truncated.push(`bullet ${i + 1}`);
        return { bf, i };
      });
      const el = (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {items.map(({ bf, i }) => (
            <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 26 }}>
              <div style={{ display: "flex", width: 58, height: 58, borderRadius: 29, backgroundColor: o.colors.fill, alignItems: "center", justifyContent: "center", fontFamily: "Body", fontWeight: 700, fontSize: 26, color: o.colors.fillText, flexShrink: 0 }}>
                {String(i + 1)}
              </div>
              <div style={{ display: "flex", paddingTop: Math.max(0, Math.round((58 - bf.size * bf.lineHeight) / 2)) }}>
                <Lines fit={bf} font="Body" weight={700} color={o.colors.text} />
              </div>
            </div>
          ))}
        </div>
      );
      parts.push({ el, h: items.reduce((n, { bf }) => n + Math.max(58, bf.height), 0) + 22 * (items.length - 1) });
    }

    const height = parts.reduce((n, p) => n + p.h, 0) + gap * (parts.length - 1);
    const fits = height <= o.maxHeight;
    if (fits || attempt === 13 || (hMax <= o.headline.min && bodyMax <= 26)) {
      if (!fits) truncated.push("block overflow");
      report.truncated = truncated;
      report.pairs.push({ fg: o.colors.text, bg: o.colors.bg, label: "headline" });
      if (copy.body) report.pairs.push({ fg: o.colors.muted, bg: o.colors.bg, label: "body" });
      if (copy.bullets?.length || (copy.kicker && o.kickerStyle === "pill")) report.pairs.push({ fg: o.colors.fillText, bg: o.colors.fill, label: "pill" });
      return {
        el: (
          <div style={{ display: "flex", flexDirection: "column", gap, width: o.width, alignItems: align === "center" ? "center" : "flex-start" }}>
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
    hMax = Math.max(o.headline.min, hMax - 8);
    bodyMax = Math.max(26, bodyMax - 2);
  }
  throw new Error("unreachable");
}

function Img({ src, w, h, radius = 0, style = {} }: { src: string; w: number; h: number; radius?: number | string; style?: Record<string, unknown> }) {
  return <img src={src} width={w} height={h} style={{ width: w, height: h, objectFit: "cover", borderRadius: radius, ...style }} />;
}

function themeColors(t: Theme): Colors {
  return { text: t.text, muted: t.muted, accent: t.accent, fill: t.fill, fillText: t.fillText, bg: t.bg };
}

// ---------------------------------------------------------------------------
// Layout families
// ---------------------------------------------------------------------------

/** Geometry + layer helpers shared by every layout. */
function frame(s: SlideInput) {
  const h = s.h ?? H;
  const safe = s.safe ?? { top: 0, bottom: 0 };
  const layer = s.layer ?? "full";
  return {
    h,
    top: safe.top,
    bottom: safe.bottom,
    extra: Math.max(0, h - H),
    /** render background parts (images, shapes, panels) */
    bg: layer !== "text",
    /** render foreground parts (copy, logo, footer) */
    fg: layer !== "background",
    textOnly: layer === "text",
  };
}

function immersive(s: SlideInput) {
  const t = s.theme;
  const f = frame(s);
  const d = hexToRgb(t.deep);
  const scrim = (a: number) => `rgba(${d.r},${d.g},${d.b},${a})`;
  const white = "#FFFFFF";
  const fill = contrast(t.fill, t.deep) >= 1.8 ? t.fill : "#FFFFFF";
  const colors: Colors = { text: white, muted: "#F2F2F2", accent: readableOn(t.deep, [t.accent, t.secondary, white], 3), fill, fillText: readableOn(fill, ["#FFFFFF", "#111111"]), bg: t.deep };
  const hasPhoto = !!s.image;
  const centered = !hasPhoto;
  const block = contentBlock(s, {
    width: W - PAD * 2,
    maxHeight: (hasPhoto ? 640 : 900) + Math.round(f.extra * 0.35),
    colors,
    headline: { max: hasPhoto ? 104 : 96, min: 52, lines: 4 },
    kickerStyle: "pill",
    align: "left",
  });
  // The scrim reaches full strength just above the first line of text, wherever the block starts.
  const textTop = f.h - (150 + f.bottom) - block.height;
  const fullAt = Math.min(0.85, Math.max(0.45, (textTop - 40) / f.h));
  const fadeStart = Math.max(0.2, fullAt - 0.22);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const bg = s.image ? (
    <Img src={s.image} w={W} h={f.h} style={{ position: "absolute", top: 0, left: 0 }} />
  ) : s.backdrop ? (
    <Img src={s.backdrop} w={W} h={f.h} style={{ position: "absolute", top: 0, left: 0 }} />
  ) : null;
  return {
    report: block.report,
    el: (
      <div style={{ display: "flex", width: W, height: f.h, position: "relative", ...(f.bg ? { backgroundColor: t.deep, backgroundImage: bg ? undefined : `linear-gradient(160deg, ${t.primary}, ${t.deep})` } : {}) }}>
        {f.bg ? bg : null}
        {f.bg ? (
          <div
            style={{
              display: "flex",
              position: "absolute",
              top: 0,
              left: 0,
              width: W,
              height: f.h,
              backgroundImage: hasPhoto
                ? `linear-gradient(180deg, ${scrim(0.45)} 0%, ${scrim(0)} 18%, ${scrim(0)} ${pct(fadeStart)}, ${scrim(s.scrimAlpha)} ${pct(fullAt)}, ${scrim(Math.min(0.96, s.scrimAlpha + 0.08))} 100%)`
                : `linear-gradient(180deg, ${scrim(0.78)}, ${scrim(0.9)})`,
            }}
          />
        ) : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", top: PAD - 20 + f.top, left: PAD, width: W - PAD * 2, justifyContent: "space-between", alignItems: "center" }}>
            <LogoMark s={s} onDark />
            <Counter s={s} color={white} />
          </div>
        ) : null}
        {f.fg ? <div style={{ display: "flex", position: "absolute", left: PAD, ...(centered ? { top: 0, height: f.h, alignItems: "center" } : { bottom: 150 + f.bottom }) }}>{block.el}</div> : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", left: PAD, bottom: 64 + f.bottom }}>
            <Footer s={s} color="rgba(255,255,255,0.82)" />
          </div>
        ) : null}
      </div>
    ),
  };
}

function split(s: SlideInput) {
  const t = s.theme;
  const f = frame(s);
  const box = imageBox("split", f.h);
  const hasPhoto = !!s.image;
  const panelTop = hasPhoto ? box.h : 0;
  const colors = themeColors(t);
  const block = contentBlock(s, {
    width: W - PAD * 2,
    maxHeight: hasPhoto ? f.h - box.h - 70 - 150 - f.bottom : f.h - 380 - 150 - f.top - f.bottom,
    colors,
    headline: { max: hasPhoto ? 84 : 92, min: 46, lines: hasPhoto ? 3 : 4 },
    kickerStyle: "label",
  });
  const number = String(s.index + 1).padStart(2, "0");
  return {
    report: block.report,
    el: (
      <div style={{ display: "flex", width: W, height: f.h, position: "relative", ...(f.bg ? { backgroundColor: t.bg } : {}) }}>
        {f.bg && s.image ? <Img src={s.image} w={box.w} h={box.h} style={{ position: "absolute", top: 0, left: 0 }} /> : null}
        {f.bg ? <div style={{ display: "flex", position: "absolute", top: panelTop, left: 0, width: W, height: 14, backgroundColor: t.fill }} /> : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", top: PAD - 24 + f.top, left: PAD, width: W - PAD * 2, justifyContent: "space-between", alignItems: "center" }}>
            <LogoMark s={s} onDark={hasPhoto ? true : isDark(t.bg)} overPhoto={hasPhoto} />
            <Counter s={s} color={hasPhoto ? "#FFFFFF" : t.accent} />
          </div>
        ) : null}
        {f.fg && !hasPhoto && s.chrome !== "vertical" ? (
          <div style={{ display: "flex", position: "absolute", top: 190 + f.top, left: PAD - 8, fontFamily: "Heading", fontWeight: 800, fontSize: 200, lineHeight: "200px", color: rgba(normalizeHex(t.accent), 0.9), letterSpacing: -6 }}>
            {number}
          </div>
        ) : null}
        {f.fg ? <div style={{ display: "flex", position: "absolute", left: PAD, top: hasPhoto ? box.h + 70 : 430 + f.top }}>{block.el}</div> : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", left: PAD, bottom: 60 + f.bottom }}>
            <Footer s={s} color={t.muted} swipeColor={t.accent} />
          </div>
        ) : null}
      </div>
    ),
  };
}

function editorial(s: SlideInput) {
  const t = s.theme;
  const f = frame(s);
  const box = imageBox("editorial", f.h);
  const hasPhoto = !!s.image;
  const colors = themeColors(t);
  const top = 200 + f.top;
  const imageBottom = 130 + f.bottom;
  const block = contentBlock(s, {
    width: W - PAD * 2,
    maxHeight: hasPhoto ? f.h - top - box.h - 60 - imageBottom : f.h - top - 170 - f.bottom,
    colors,
    headline: { max: hasPhoto ? 96 : 112, min: 50, lines: hasPhoto ? 3 : 5 },
    kickerStyle: "label",
  });
  const issue =
    s.total > 1 && s.chrome !== "vertical"
      ? `${String(s.index + 1).padStart(2, "0")} / ${String(s.total).padStart(2, "0")}`
      : s.copy.kicker
        ? ""
        : sanitizeForFont(s.fonts.body, s.brandName.toUpperCase());
  return {
    report: block.report,
    el: (
      <div style={{ display: "flex", flexDirection: "column", width: W, height: f.h, position: "relative", ...(f.bg ? { backgroundColor: t.bg } : {}) }}>
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", top: 70 + f.top, left: PAD, width: W - PAD * 2, justifyContent: "space-between", alignItems: "center" }}>
            <LogoMark s={s} onDark={isDark(t.bg)} max={{ w: 200, h: 64 }} />
            <div style={{ display: "flex", fontFamily: "Body", fontWeight: 700, fontSize: 24, letterSpacing: 3, color: t.muted }}>{issue}</div>
          </div>
        ) : null}
        {f.bg ? <div style={{ display: "flex", position: "absolute", top: 168 + f.top, left: PAD, width: W - PAD * 2, height: 2, backgroundColor: rgba(normalizeHex(t.text), 0.18) }} /> : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", top: hasPhoto ? top : Math.max(top, Math.round((top + (f.h - 150 - f.bottom) - block.height) / 2)), left: PAD }}>{block.el}</div>
        ) : null}
        {f.bg && s.image ? (
          <div style={{ display: "flex", position: "absolute", left: PAD, bottom: imageBottom, borderRadius: 36, overflow: "hidden" }}>
            <Img src={s.image} w={box.w} h={box.h} radius={36} />
          </div>
        ) : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", left: PAD, bottom: 56 + f.bottom }}>
            <Footer s={s} color={t.muted} swipeColor={t.accent} />
          </div>
        ) : null}
      </div>
    ),
  };
}

function bold(s: SlideInput) {
  const t = s.theme;
  const f = frame(s);
  const box = imageBox("bold", f.h);
  const hasPhoto = !!s.image;
  const colors = themeColors(t);
  const shape = isDark(t.bg) ? mix(t.bg, "#FFFFFF", 0.1) : mix(t.bg, "#000000", 0.07);
  // Text sits under the photo circle; never let it grow into it.
  const photoBottom = 130 + f.top + box.h + 24 + 50;
  const block = contentBlock(s, {
    width: W - PAD * 2,
    maxHeight: hasPhoto ? Math.min(700 + Math.round(f.extra * 0.3), f.h - photoBottom - 150 - f.bottom) : 930 + Math.round(f.extra * 0.3),
    colors,
    headline: { max: s.copy.role === "cover" ? 128 : 104, min: 54, lines: 5 },
    kickerStyle: "label",
  });
  return {
    report: block.report,
    el: (
      <div style={{ display: "flex", width: W, height: f.h, position: "relative", overflow: "hidden", ...(f.bg ? { backgroundColor: t.bg } : {}) }}>
        {f.bg ? <div style={{ display: "flex", position: "absolute", top: -260 + f.top, right: -260, width: 820, height: 820, borderRadius: 410, backgroundColor: shape }} /> : null}
        {f.bg ? <div style={{ display: "flex", position: "absolute", bottom: -300, right: -300, width: 480, height: 480, borderRadius: 240, border: `28px solid ${rgba(normalizeHex(t.accent), 0.28)}` }} /> : null}
        {f.bg && s.image ? (
          <div style={{ display: "flex", position: "absolute", top: 130 + f.top, right: 90, width: box.w + 24, height: box.h + 24, borderRadius: (box.w + 24) / 2, backgroundColor: t.fill, alignItems: "center", justifyContent: "center" }}>
            <Img src={s.image} w={box.w} h={box.h} radius={box.w / 2} />
          </div>
        ) : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", top: PAD - 20 + f.top, left: PAD, width: W - PAD * 2, justifyContent: "space-between", alignItems: "center" }}>
            <LogoMark s={s} onDark={isDark(t.bg)} />
            {!hasPhoto ? <Counter s={s} color={t.accent} /> : null}
          </div>
        ) : null}
        {f.fg ? <div style={{ display: "flex", position: "absolute", left: PAD, bottom: 150 + f.bottom }}>{block.el}</div> : null}
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", left: PAD, bottom: 60 + f.bottom }}>
            <Footer s={s} color={t.muted} swipeColor={t.accent} />
          </div>
        ) : null}
      </div>
    ),
  };
}

function card(s: SlideInput) {
  const t = s.theme;
  const f = frame(s);
  const box = imageBox("card", f.h);
  const hasPhoto = !!s.image;
  const cardTop = 170 + f.top;
  const cardBottom = 140 + f.bottom;
  const cardH = f.h - cardTop - cardBottom;
  const inner = box.w - 112;
  const colors: Colors = { text: t.surfaceText, muted: t.surfaceMuted, accent: t.surfaceAccent, fill: t.fill, fillText: t.fillText, bg: t.surface };
  if (contrast(colors.fill, t.surface) < 1.4) colors.fill = t.primary;
  colors.fillText = readableOn(colors.fill, ["#FFFFFF", "#111111"]);
  const block = contentBlock(s, {
    width: inner,
    maxHeight: hasPhoto ? cardH - box.h - 112 : cardH - 112 - 90,
    colors,
    headline: { max: hasPhoto ? 80 : 96, min: 42, lines: hasPhoto ? 3 : 5 },
    kickerStyle: "label",
  });
  const g1 = t.tone === "light" ? tint(t.primary, 0.75) : t.tone === "dark" ? t.deep : t.primary;
  const g2 = t.tone === "light" ? tint(t.secondary, 0.85) : t.tone === "dark" ? mix(t.deep, t.primary, 0.45) : mix(t.primary, t.secondary, 0.6);
  const onBg = isDark(mix(g1, g2, 0.5));
  return {
    report: block.report,
    el: (
      <div style={{ display: "flex", width: W, height: f.h, position: "relative", ...(f.bg ? { backgroundImage: `linear-gradient(155deg, ${g1} 0%, ${g2} 100%)` } : {}) }}>
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", top: 62 + f.top, left: 72, width: W - 144, justifyContent: "space-between", alignItems: "center" }}>
            <LogoMark s={s} onDark={onBg} max={{ w: 200, h: 60 }} />
            <Counter s={s} color={onBg ? "#FFFFFF" : "#111111"} />
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            position: "absolute",
            top: cardTop,
            left: 72,
            width: box.w,
            height: cardH,
            borderRadius: 44,
            overflow: "hidden",
            ...(f.bg ? { backgroundColor: t.surface, boxShadow: "0 30px 80px rgba(0,0,0,0.22)" } : {}),
          }}
        >
          {hasPhoto ? (f.bg ? <Img src={s.image!} w={box.w} h={box.h} radius="44px 44px 0 0" /> : <div style={{ display: "flex", width: box.w, height: box.h, flexShrink: 0 }} />) : null}
          <div style={{ display: "flex", flexDirection: "column", padding: 56, gap: 28, flexGrow: 1, justifyContent: hasPhoto ? "flex-start" : "center" }}>
            {f.fg && !hasPhoto && s.chrome !== "vertical" ? (
              <div style={{ display: "flex", width: 72, height: 72, borderRadius: 22, backgroundColor: colors.fill, alignItems: "center", justifyContent: "center", fontFamily: "Heading", fontWeight: 800, fontSize: 34, color: colors.fillText }}>
                {String(s.index + 1)}
              </div>
            ) : null}
            {f.fg ? block.el : null}
          </div>
        </div>
        {f.fg ? (
          <div style={{ display: "flex", position: "absolute", left: 72, bottom: 54 + f.bottom }}>
            <Footer s={s} color={onBg ? "rgba(255,255,255,0.85)" : "rgba(17,17,17,0.75)"} />
          </div>
        ) : null}
      </div>
    ),
  };
}

export function renderLayout(s: SlideInput): { el: ReactNode; report: SlideReport } {
  switch (s.layout) {
    case "immersive":
      return immersive(s);
    case "split":
      return split(s);
    case "editorial":
      return editorial(s);
    case "bold":
      return bold(s);
    case "card":
      return card(s);
  }
}
