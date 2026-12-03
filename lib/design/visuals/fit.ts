import "server-only";
import sharp from "sharp";

/**
 * Intelligent cropping. `cover` crops around a focal point (or sharp's attention model); `contain`
 * keeps the whole subject visible (products, people, user uploads) on a soft extended backdrop
 * with a gentle shadow, so nothing is cut off or distorted.
 */
export async function fitImage(buf: Buffer, w: number, h: number, opts: { fit?: "cover" | "contain"; focus?: { x: number; y: number } | null; backdrop?: string } = {}): Promise<Buffer> {
  const img = sharp(buf).rotate();
  const meta = await img.metadata();
  const iw = meta.width ?? w;
  const ih = meta.height ?? h;
  const ratio = iw / ih / (w / h);
  // Contain when asked, or when a cover crop would remove more than ~40% of a preserved subject.
  const contain = opts.fit === "contain" && (ratio > 1.25 || ratio < 0.8 || meta.hasAlpha);
  if (!contain) {
    if (opts.focus) {
      const scale = Math.max(w / iw, h / ih);
      const sw = Math.round(w / scale);
      const sh = Math.round(h / scale);
      const left = Math.round(Math.min(iw - sw, Math.max(0, opts.focus.x * iw - sw / 2)));
      const top = Math.round(Math.min(ih - sh, Math.max(0, opts.focus.y * ih - sh / 2)));
      return sharp(buf).rotate().extract({ left, top, width: Math.min(sw, iw), height: Math.min(sh, ih) }).resize(w, h, { fit: "cover" }).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer();
    }
    return sharp(buf).rotate().resize(w, h, { fit: "cover", position: sharp.strategy.attention }).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer();
  }

  // Backdrop: brand colour for cutouts, otherwise a blurred, slightly darkened extension of the photo.
  const back = meta.hasAlpha
    ? await sharp({ create: { width: w, height: h, channels: 3, background: opts.backdrop ?? "#EFEAE4" } }).png().toBuffer()
    : await sharp(buf).rotate().resize(Math.round(w / 8), Math.round(h / 8), { fit: "cover" }).blur(6).modulate({ brightness: 0.82, saturation: 0.85 }).resize(w, h).png().toBuffer();
  const maxW = Math.round(w * 0.86);
  const maxH = Math.round(h * 0.86);
  const subject = await sharp(buf).rotate().resize(maxW, maxH, { fit: "inside" }).png().toBuffer({ resolveWithObject: true });
  const sx = Math.round((w - subject.info.width) / 2);
  const sy = Math.round((h - subject.info.height) / 2);
  const shadow = await sharp({ create: { width: subject.info.width + 120, height: subject.info.height + 120, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp({ create: { width: subject.info.width, height: subject.info.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.32 } } }).png().toBuffer(), left: 60, top: 72 }])
    .blur(26)
    .png()
    .toBuffer();
  return sharp(back)
    .composite([
      { input: shadow, left: sx - 60, top: sy - 60 },
      { input: subject.data, left: sx, top: sy },
    ])
    .jpeg({ quality: 90 })
    .toBuffer();
}
