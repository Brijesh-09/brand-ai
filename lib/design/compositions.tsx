import "server-only";
import type { ReactNode } from "react";
import type { SlideCopy } from "@/lib/schemas";
import { hexToRgb, isDark, mix, readableOn, rgba, tint } from "@/lib/render/color";
import { contentBlock, Counter, Decoration, Footer, Img, LogoMark, logoSize, onBg, onCard, W, type BlockColors, type DesignFonts, type LogoAsset, type Palette, type SlideReport } from "./primitives";
import type { Box, CompositionId, FormatSpec, ImageSlotKey, Theme, ThemeStyle } from "./types";

export type SlideCtx = {
  theme: Theme;
  style: ThemeStyle;
  p: Palette;
  fonts: DesignFonts;
  copy: SlideCopy;
  index: number;
  total: number;
  fmt: FormatSpec;
  layer: "full" | "background" | "text";
  /** Cropped data URLs keyed by image slot. */
  images: Partial<Record<ImageSlotKey, string>>;
  scrimAlpha: number;
  logo: LogoAsset | null;
  brandName: string;
  handle: string | null;
};

export type Composed = { el: ReactNode; report: SlideReport; boxes: Box[] };
type Rect = { x: number; y: number; w: number; h: number };

export type CompositionDef = {
  id: CompositionId;
  label: string;
  /** Text may sit on top of the photo (protected by a scrim). */
  textOverImage: boolean;
  /** Image boxes to crop for, given the slide (some slides in a carousel skip imagery). */
  imageBoxes: (fmt: FormatSpec, style: ThemeStyle, withImage: boolean) => Partial<Record<ImageSlotKey, Rect & { round?: boolean }>>;
  render: (ctx: SlideCtx) => Composed;
};

// ---------------------------------------------------------------------------
// Shared frame geometry

function frame(fmt: FormatSpec, style: ThemeStyle) {
  const h = fmt.h;
  const M = style.margin;
  const top = 62 + fmt.safe.top; // header baseline
  const bottomOff = 54 + fmt.safe.bottom; // footer distance from bottom
  const contentTop = top + 104;
  const contentBottom = h - (bottomOff + 72);
  return { h, M, top, bottomOff, contentTop, contentBottom, avail: contentBottom - contentTop, vertical: fmt.chrome === "vertical" };
}

const layers = (ctx: SlideCtx) => ({ bg: ctx.layer !== "text", fg: ctx.layer !== "background" });
const abs = (r: Partial<Rect> & Record<string, unknown>) => ({ display: "flex", position: "absolute" as const, ...r });

/** Header (logo + counter) and footer, plus their QA boxes. */
function chrome(ctx: SlideCtx, o: { onDark: boolean; overPhoto?: boolean; footerColor: string; width?: number; left?: number }) {
  const g = frame(ctx.fmt, ctx.style);
  const { fg } = layers(ctx);
  const left = o.left ?? g.M;
  const width = o.width ?? W - g.M * 2;
  const ls = logoSize(ctx.logo, ctx.brandName);
  const logoBox: Box = {
    role: "logo",
    x: ctx.style.logo === "top-center" ? Math.round((W - ls.w) / 2) : left,
    y: ctx.style.logo === "bottom-left" ? g.h - g.bottomOff - ls.h : g.top - 4,
    w: ls.w + (ctx.logo ? 0 : 0),
    h: ls.h,
  };
  const swipe = ctx.total > 1 && ctx.index < ctx.total - 1 && ctx.fmt.chrome === "carousel";
  const counterColor = o.overPhoto ? "#FFFFFF" : ctx.p.accent;
  const logoEl = <LogoMark logo={ctx.logo} brandName={ctx.brandName} fonts={ctx.fonts} onDark={o.onDark} overPhoto={o.overPhoto} />;
  const header = fg ? (
    <div style={abs({ top: g.top - 4, left, width, justifyContent: ctx.style.logo === "top-center" ? "center" : "space-between", alignItems: "center" })}>
      {ctx.style.logo !== "bottom-left" ? logoEl : <div style={{ display: "flex" }} />}
      {ctx.style.logo !== "top-center" ? <Counter index={ctx.index} total={ctx.total} chrome={ctx.fmt.chrome} color={counterColor} /> : null}
    </div>
  ) : null;
  const footer = fg ? (
    <div style={abs({ left, bottom: g.bottomOff, width, alignItems: "center", gap: 16 })}>
      {ctx.style.logo === "bottom-left" ? logoEl : null}
      {ctx.style.footer === "handle" ? <Footer handle={ctx.handle} fonts={ctx.fonts} width={ctx.style.logo === "bottom-left" ? width - ls.w - 16 : width} color={o.footerColor} swipe={swipe} /> : null}
    </div>
  ) : null;
  const boxes: Box[] = [logoBox, { role: "footer", x: left, y: g.h - g.bottomOff - 30, w: width, h: 30 }];
  return { header, footer, boxes };
}

function textBox(x: number, y: number, w: number, h: number, overImageAllowed = false): Box {
  return { role: "text", x, y, w, h, overImageAllowed };
}

function scrimStyle(deep: string, alpha: number, textTop: number, h: number) {
  const d = hexToRgb(deep);
  const s = (a: number) => `rgba(${d.r},${d.g},${d.b},${a})`;
  const fullAt = Math.min(0.85, Math.max(0.42, (textTop - 40) / h));
  const fadeStart = Math.max(0.18, fullAt - 0.22);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return `linear-gradient(180deg, ${s(0.42)} 0%, ${s(0)} 16%, ${s(0)} ${pct(fadeStart)}, ${s(alpha)} ${pct(fullAt)}, ${s(Math.min(0.96, alpha + 0.08))} 100%)`;
}

const photoColors = (p: Palette): BlockColors => {
  const fill = p.fill;
  return { text: "#FFFFFF", muted: "#F1F1F1", accent: readableOn(p.deep, [p.accent, p.secondary, "#FFFFFF"], 3), fill, fillText: readableOn(fill, ["#FFFFFF", "#141414"]), bg: p.deep };
};

const root = (ctx: SlideCtx, bgStyle: Record<string, unknown>, children: ReactNode) => (
  <div style={{ display: "flex", width: W, height: ctx.fmt.h, position: "relative", overflow: "hidden", ...(layers(ctx).bg ? bgStyle : {}) }}>{children}</div>
);

// ---------------------------------------------------------------------------
// 1. Full-bleed photo with adaptive scrim

const fullbleed: CompositionDef = {
  id: "fullbleed",
  label: "Full-bleed photo",
  textOverImage: true,
  imageBoxes: (fmt, _s, withImage) => (withImage ? { hero: { x: 0, y: 0, w: W, h: fmt.h } } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const colors = photoColors(ctx.p);
    const width = W - g.M * 2;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: Math.round(g.h * (g.vertical ? 0.42 : 0.5)), colors, headline: { max: 104, min: 50, lines: 4 } });
    const anchorBottom = g.bottomOff + 82;
    const textTop = hero ? g.h - anchorBottom - block.height : Math.round((g.contentTop + g.contentBottom - block.height) / 2);
    const c = chrome(ctx, { onDark: true, footerColor: "rgba(255,255,255,0.85)" });
    const xText = ctx.style.align === "center" ? Math.round((W - width) / 2) : g.M;
    return {
      report: block.report,
      boxes: [...(hero ? [{ role: "image" as const, x: 0, y: 0, w: W, h: g.h }] : []), textBox(xText, textTop, width, block.height, true), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.deep, backgroundImage: hero ? undefined : `linear-gradient(160deg, ${ctx.p.primary}, ${ctx.p.deep})` }, (
        <>
          {bg && hero ? <Img src={hero} w={W} h={g.h} style={{ position: "absolute", top: 0, left: 0 }} /> : null}
          {bg ? <div style={abs({ top: 0, left: 0, width: W, height: g.h, backgroundImage: hero ? scrimStyle(ctx.p.deep, ctx.scrimAlpha, textTop, g.h) : `linear-gradient(180deg, rgba(0,0,0,0.15), rgba(0,0,0,0.35))` })} /> : null}
          {c.header}
          {fg ? <div style={abs({ left: xText, top: textTop })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 2. Split: photo above a brand panel

function splitGeom(fmt: FormatSpec) {
  const usable = fmt.h - fmt.safe.bottom;
  return Math.round(fmt.chrome === "vertical" ? usable * 0.56 : fmt.h * 0.52);
}

const split: CompositionDef = {
  id: "split",
  label: "Split panel",
  textOverImage: false,
  imageBoxes: (fmt, _s, withImage) => (withImage ? { hero: { x: 0, y: 0, w: W, h: splitGeom(fmt) } } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const imgH = hero ? splitGeom(ctx.fmt) : 0;
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const textTop = hero ? imgH + 64 : g.contentTop + 40;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: g.contentBottom - textTop, colors, headline: { max: hero ? 84 : 100, min: 44, lines: hero ? 3 : 5 } });
    const c = chrome(ctx, { onDark: hero ? true : isDark(ctx.p.bg), overPhoto: !!hero, footerColor: ctx.p.muted });
    const xText = ctx.style.align === "center" ? Math.round((W - width) / 2) : g.M;
    return {
      report: block.report,
      boxes: [...(hero ? [{ role: "image" as const, x: 0, y: 0, w: W, h: imgH }] : []), textBox(xText, textTop, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg && hero ? <Img src={hero} w={W} h={imgH} style={{ position: "absolute", top: 0, left: 0 }} /> : null}
          {bg && hero ? <div style={abs({ top: imgH, left: 0, width: W, height: 12, backgroundColor: ctx.p.fill })} /> : null}
          {bg && !hero ? <Decoration decor={ctx.style.decor} p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {c.header}
          {fg ? <div style={abs({ left: xText, top: textTop })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 3. Editorial: headline first, framed photo below

function editorialImg(fmt: FormatSpec, style: ThemeStyle) {
  const g = frame(fmt, style);
  const h = 480 + Math.round(Math.max(0, fmt.h - 1350) * 0.18);
  return { x: g.M, y: g.contentBottom - h, w: W - g.M * 2, h };
}

const editorial: CompositionDef = {
  id: "editorial",
  label: "Editorial",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => (withImage ? { hero: editorialImg(fmt, s) } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const box = editorialImg(ctx.fmt, ctx.style);
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const textTop = g.contentTop + 18;
    const maxH = hero ? box.y - 56 - textTop : g.contentBottom - textTop;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: maxH, colors, headline: { max: hero ? 96 : 116, min: 48, lines: hero ? 3 : 5 } });
    // Short copy sits optically centered in the space above the photo instead of leaving a gap.
    const top = hero ? textTop + Math.max(0, Math.round((maxH - block.height) * 0.4)) : Math.max(textTop, Math.round((textTop + g.contentBottom - block.height) / 2));
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    const xText = ctx.style.align === "center" ? Math.round((W - width) / 2) : g.M;
    return {
      report: block.report,
      boxes: [...(hero ? [{ role: "image" as const, ...box }] : []), textBox(xText, top, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg && ctx.style.decor !== "none" && ctx.style.decor !== "rules" ? <Decoration decor={ctx.style.decor} p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {bg ? <div style={abs({ top: g.top + 82, left: g.M, width, height: 2, backgroundColor: ctx.p.line })} /> : null}
          {c.header}
          {fg ? <div style={abs({ left: xText, top })}>{block.el}</div> : null}
          {bg && hero ? (
            <div style={abs({ left: box.x, top: box.y, borderRadius: ctx.style.radius, overflow: "hidden" })}>
              <Img src={hero} w={box.w} h={box.h} radius={ctx.style.radius} />
            </div>
          ) : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 4. Poster: type-first with a circular photo accent

function posterImg(fmt: FormatSpec, style: ThemeStyle) {
  const g = frame(fmt, style);
  const d = g.vertical ? 470 : 400;
  return { x: W - 90 - d, y: g.contentTop - 20, w: d, h: d, round: true };
}

const poster: CompositionDef = {
  id: "poster",
  label: "Poster",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => (withImage ? { accent: posterImg(fmt, s) } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const acc = ctx.images.accent ?? ctx.images.hero;
    const box = posterImg(ctx.fmt, ctx.style);
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const limitTop = acc ? box.y + box.h + 56 : g.contentTop + 30;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: g.contentBottom - limitTop, colors, headline: { max: ctx.copy.role === "cover" ? 132 : 108, min: 54, lines: 5 } });
    const textTop = g.contentBottom - block.height;
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    const decor = ctx.style.decor === "none" ? "circles" : ctx.style.decor;
    return {
      report: block.report,
      boxes: [...(acc ? [{ role: "image" as const, ...box }] : []), textBox(g.M, textTop, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg ? <Decoration decor={decor} p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {bg && acc ? (
            <div style={abs({ left: box.x - 12, top: box.y - 12, width: box.w + 24, height: box.h + 24, borderRadius: (box.w + 24) / 2, backgroundColor: ctx.p.fill, alignItems: "center", justifyContent: "center" })}>
              <Img src={acc} w={box.w} h={box.h} radius={box.w / 2} />
            </div>
          ) : null}
          {c.header}
          {fg ? <div style={abs({ left: g.M, top: textTop })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 5. Card: floating card on a brand gradient

function cardGeom(fmt: FormatSpec, style: ThemeStyle, withImage: boolean) {
  const g = frame(fmt, style);
  const x = 72;
  const y = g.contentTop - 10;
  const w = W - 144;
  const h = g.contentBottom + 20 - y;
  return { card: { x, y, w, h }, img: withImage ? { x, y, w, h: Math.round(h * (g.vertical ? 0.55 : 0.5)) } : null };
}

const card: CompositionDef = {
  id: "card",
  label: "Floating card",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => {
    const { img } = cardGeom(fmt, s, withImage);
    return img ? { hero: img } : {};
  },
  render(ctx) {
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const geo = cardGeom(ctx.fmt, ctx.style, !!hero);
    const colors = onCard(ctx.p);
    const pad = 52;
    const inner = geo.card.w - pad * 2;
    const textTop = (geo.img ? geo.img.y + geo.img.h : geo.card.y) + pad;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width: inner, maxHeight: geo.card.y + geo.card.h - pad - textTop, colors, headline: { max: hero ? 78 : 96, min: 42, lines: hero ? 3 : 5 } });
    const top = hero ? textTop : Math.round(geo.card.y + (geo.card.h - block.height) / 2);
    const light = ctx.p.surface === "light" || ctx.p.surface === "paper";
    const g1 = light ? tint(ctx.p.primary, 0.78) : ctx.p.surface === "dark" ? ctx.p.deep : ctx.p.primary;
    const g2 = light ? tint(ctx.p.secondary, 0.86) : ctx.p.surface === "dark" ? mix(ctx.p.deep, ctx.p.primary, 0.45) : mix(ctx.p.primary, ctx.p.secondary, 0.6);
    const dark = isDark(mix(g1, g2, 0.5));
    const c = chrome(ctx, { onDark: dark, footerColor: dark ? "rgba(255,255,255,0.85)" : "rgba(20,20,20,0.72)", left: 72, width: W - 144 });
    const r = ctx.style.radius;
    return {
      report: block.report,
      boxes: [...(geo.img ? [{ role: "image" as const, ...geo.img }] : []), textBox(geo.card.x + pad, top, inner, block.height), ...c.boxes],
      el: root(ctx, { backgroundImage: `linear-gradient(155deg, ${g1} 0%, ${g2} 100%)` }, (
        <>
          {bg ? <div style={abs({ left: geo.card.x, top: geo.card.y, width: geo.card.w, height: geo.card.h, borderRadius: r, backgroundColor: ctx.p.card, boxShadow: "0 30px 80px rgba(0,0,0,0.2)" })} /> : null}
          {bg && hero && geo.img ? (
            <div style={abs({ left: geo.img.x, top: geo.img.y, borderTopLeftRadius: r, borderTopRightRadius: r, overflow: "hidden" })}>
              <Img src={hero} w={geo.img.w} h={geo.img.h} />
            </div>
          ) : null}
          {c.header}
          {fg ? <div style={abs({ left: geo.card.x + pad, top })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 6. Frame: gallery-style inset photograph with caption

function frameImg(fmt: FormatSpec, style: ThemeStyle) {
  const g = frame(fmt, style);
  const w = W - g.M * 2;
  const h = Math.round(g.avail * (g.vertical ? 0.56 : 0.58));
  return { x: g.M, y: g.contentTop, w, h };
}

const frameComp: CompositionDef = {
  id: "frame",
  label: "Gallery frame",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => (withImage ? { hero: frameImg(fmt, s) } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const box = frameImg(ctx.fmt, ctx.style);
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const textTop = hero ? box.y + box.h + 54 : g.contentTop;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: g.contentBottom - textTop, colors, headline: { max: hero ? (g.vertical ? 92 : 80) : 104, min: 40, lines: hero ? 3 : 5 } });
    // Center the caption in the space under the photo so tall formats don't leave a dead band.
    const top = hero ? textTop + Math.max(0, Math.round((g.contentBottom - textTop - block.height) * 0.35)) : Math.round((g.contentTop + g.contentBottom - block.height) / 2);
    const xText = ctx.style.align === "center" ? Math.round((W - width) / 2) : g.M;
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    const lineColor = ctx.p.accent.startsWith("#") ? rgba(ctx.p.accent, 0.7) : ctx.p.line;
    return {
      report: block.report,
      boxes: [...(hero ? [{ role: "image" as const, ...box }] : []), textBox(xText, top, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg && hero && ctx.style.decor === "frame-line" ? <div style={abs({ left: box.x + 20, top: box.y + 20, width: box.w, height: box.h, border: `2px solid ${lineColor}` })} /> : null}
          {bg && hero ? (
            <div style={abs({ left: box.x, top: box.y, borderRadius: ctx.style.radius, overflow: "hidden" })}>
              <Img src={hero} w={box.w} h={box.h} radius={ctx.style.radius} />
            </div>
          ) : null}
          {bg && ctx.style.decor === "rules" ? <div style={abs({ left: Math.round(W / 2 - 40), top: (hero ? box.y + box.h : g.contentTop) + 26, width: 80, height: 2, backgroundColor: ctx.p.accent })} /> : null}
          {c.header}
          {fg ? <div style={abs({ left: xText, top })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 7. Duo: two overlapping frames (hero + detail crop)

function duoGeom(fmt: FormatSpec, style: ThemeStyle) {
  const g = frame(fmt, style);
  const inner = W - g.M * 2;
  const hero = { x: g.M, y: g.contentTop, w: Math.round(inner * 0.64), h: Math.round(g.avail * (g.vertical ? 0.46 : 0.5)) };
  const dw = Math.round(inner * 0.44);
  const dh = Math.round(hero.h * 0.72);
  const detail = { x: W - g.M - dw, y: hero.y + Math.round(hero.h * 0.42), w: dw, h: dh };
  return { hero, detail, imagesBottom: Math.max(hero.y + hero.h, detail.y + detail.h) };
}

const duo: CompositionDef = {
  id: "duo",
  label: "Duo frames",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => {
    if (!withImage) return {};
    const d = duoGeom(fmt, s);
    return { hero: d.hero, detail: d.detail };
  },
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const detail = ctx.images.detail;
    const d = duoGeom(ctx.fmt, ctx.style);
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const textTop = hero ? d.imagesBottom + 56 : g.contentTop + 20;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: g.contentBottom - textTop, colors, headline: { max: hero ? 80 : 104, min: 42, lines: hero ? 3 : 5 } });
    const top = hero ? textTop : Math.round((g.contentTop + g.contentBottom - block.height) / 2);
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    const r = ctx.style.radius;
    return {
      report: block.report,
      boxes: [...(hero ? [{ role: "image" as const, ...d.hero }, { role: "image" as const, ...d.detail }] : []), textBox(g.M, top, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg && ctx.style.decor === "blob" ? <Decoration decor="blob" p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {bg && hero ? (
            <div style={abs({ left: d.hero.x, top: d.hero.y, borderRadius: r, overflow: "hidden" })}>
              <Img src={hero} w={d.hero.w} h={d.hero.h} radius={r} />
            </div>
          ) : null}
          {bg && hero && detail ? (
            <div style={abs({ left: d.detail.x - 10, top: d.detail.y - 10, padding: 10, backgroundColor: ctx.p.bg, borderRadius: r ? r + 10 : 0 })}>
              <Img src={detail} w={d.detail.w} h={d.detail.h} radius={r} />
            </div>
          ) : null}
          {c.header}
          {fg ? <div style={abs({ left: g.M, top })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 8. Sidebar: text column beside a tall image or graphic panel

function sidebarGeom(fmt: FormatSpec, style: ThemeStyle) {
  const g = frame(fmt, style);
  const inner = W - g.M * 2;
  const textW = Math.round(inner * 0.58);
  const panel = { x: g.M + textW + 36, y: g.contentTop, w: inner - textW - 36, h: g.avail };
  return { textW, panel };
}

const sidebar: CompositionDef = {
  id: "sidebar",
  label: "Sidebar",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => (withImage ? { hero: sidebarGeom(fmt, s).panel } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const { textW, panel } = sidebarGeom(ctx.fmt, ctx.style);
    const colors = onBg(ctx.p);
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: { ...ctx.style, align: "left" }, width: textW, maxHeight: g.avail, colors, headline: { max: 80, min: 38, lines: 6 }, align: "left" });
    const top = Math.round(g.contentTop + (g.avail - block.height) * 0.38);
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    const r = ctx.style.radius;
    const accent = ctx.p.accent.startsWith("#") ? ctx.p.accent : ctx.p.primary;
    return {
      report: block.report,
      boxes: [{ role: "image", ...panel }, textBox(g.M, top, textW, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg ? <Decoration decor={ctx.style.decor === "grid" ? "grid" : "none"} p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {bg ? <div style={abs({ left: 0, top: 0, width: 16, height: g.h, backgroundColor: ctx.p.fill })} /> : null}
          {bg ? (
            hero ? (
              <div style={abs({ left: panel.x, top: panel.y, borderRadius: r, overflow: "hidden" })}>
                <Img src={hero} w={panel.w} h={panel.h} radius={r} />
              </div>
            ) : (
              <div style={abs({ left: panel.x, top: panel.y, width: panel.w, height: panel.h, borderRadius: r, backgroundImage: `linear-gradient(170deg, ${accent}, ${ctx.p.primary})`, alignItems: "flex-end", justifyContent: "center", paddingBottom: 40 })}>
                <div style={{ display: "flex", fontFamily: "Heading", fontWeight: ctx.fonts.headingWeight, fontSize: 150, color: rgba(readableOn(ctx.p.primary, ["#FFFFFF", "#141414"]), 0.85), letterSpacing: -6 }}>{String(ctx.index + 1).padStart(2, "0")}</div>
              </div>
            )
          ) : null}
          {c.header}
          {fg ? <div style={abs({ left: g.M, top })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 9. Stack: lesson layout, headline + list, optional image strip

function stackImg(fmt: FormatSpec, style: ThemeStyle) {
  const g = frame(fmt, style);
  const h = g.vertical ? 420 : 300;
  return { x: g.M, y: g.contentBottom - h, w: W - g.M * 2, h };
}

const stack: CompositionDef = {
  id: "stack",
  label: "Lesson stack",
  textOverImage: false,
  imageBoxes: (fmt, s, withImage) => (withImage ? { hero: stackImg(fmt, s) } : {}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const hero = ctx.images.hero;
    const box = stackImg(ctx.fmt, ctx.style);
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const textTop = g.contentTop + 10;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: (hero ? box.y - 48 : g.contentBottom) - textTop, colors, headline: { max: 92, min: 44, lines: 4 } });
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    return {
      report: block.report,
      boxes: [...(hero ? [{ role: "image" as const, ...box }] : []), textBox(g.M, textTop, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg ? <Decoration decor={ctx.style.decor} p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {c.header}
          {fg ? <div style={abs({ left: g.M, top: textTop })}>{block.el}</div> : null}
          {bg && hero ? (
            <div style={abs({ left: box.x, top: box.y, borderRadius: ctx.style.radius, overflow: "hidden" })}>
              <Img src={hero} w={box.w} h={box.h} radius={ctx.style.radius} />
            </div>
          ) : null}
          {c.footer}
        </>
      )),
    };
  },
};

// ---------------------------------------------------------------------------
// 10. Type only: typography as the visual

const typeonly: CompositionDef = {
  id: "typeonly",
  label: "Typographic",
  textOverImage: false,
  imageBoxes: () => ({}),
  render(ctx) {
    const g = frame(ctx.fmt, ctx.style);
    const { bg, fg } = layers(ctx);
    const colors = onBg(ctx.p);
    const width = W - g.M * 2;
    const block = contentBlock({ copy: ctx.copy, index: ctx.index, fonts: ctx.fonts, style: ctx.style, width, maxHeight: g.avail, colors, headline: { max: 142, min: 52, lines: 6 } });
    const top = Math.round((g.contentTop + g.contentBottom - block.height) / 2);
    const xText = ctx.style.align === "center" ? Math.round((W - width) / 2) : g.M;
    const c = chrome(ctx, { onDark: isDark(ctx.p.bg), footerColor: ctx.p.muted });
    return {
      report: block.report,
      boxes: [textBox(xText, top, width, block.height), ...c.boxes],
      el: root(ctx, { backgroundColor: ctx.p.bg }, (
        <>
          {bg ? <Decoration decor={ctx.style.decor === "none" || ctx.style.decor === "rules" || ctx.style.decor === "frame-line" ? "corner" : ctx.style.decor} p={ctx.p} h={g.h} safeTop={ctx.fmt.safe.top} /> : null}
          {c.header}
          {fg ? <div style={abs({ left: xText, top })}>{block.el}</div> : null}
          {c.footer}
        </>
      )),
    };
  },
};

export const COMPOSITION_DEFS: Record<CompositionId, CompositionDef> = {
  fullbleed,
  split,
  editorial,
  poster,
  card,
  frame: frameComp,
  duo,
  sidebar,
  stack,
  typeonly,
};

/** Every composition handles image-less slides itself, so carousels keep one consistent system. */
export function compositionFor(id: CompositionId): CompositionDef {
  return COMPOSITION_DEFS[id] ?? COMPOSITION_DEFS.editorial;
}
