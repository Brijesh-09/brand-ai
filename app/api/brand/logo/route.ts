import sharp from "sharp";
import { handle, HttpError, json } from "@/lib/http";
import type { BrandProfile } from "@/lib/schemas";
import { requireViewer } from "@/lib/security/identity";
import { signedUrls, uploadPng } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentBrandRow } from "@/lib/views";

const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);

/** Optional logo upload with strict validation: type, size, real image decode, dimensions. */
export const POST = handle(async (req: Request) => {
  const viewer = await requireViewer();
  const row = await currentBrandRow(viewer);
  if (!row || row.status !== "ready") throw new HttpError(404, "Scan your website first.");

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose an image file to upload.");
  if (!ALLOWED.has(file.type)) throw new HttpError(415, "Logos must be PNG, JPG, WebP or SVG.");
  if (file.size > MAX_BYTES) throw new HttpError(413, "Logo files must be under 3 MB.");

  const buf = Buffer.from(await file.arrayBuffer());
  const isSvg = file.type === "image/svg+xml";
  if (isSvg && /<script|<foreignObject|\bon\w+\s*=|xlink:href\s*=\s*["']?(?!#)|href\s*=\s*["']?(?:https?:|data:|file:)/i.test(buf.toString("utf8"))) {
    throw new HttpError(400, "This SVG contains scripts or external references and can't be used.");
  }
  let png: Buffer;
  try {
    const img = sharp(buf, { density: isSvg ? 300 : 72, limitInputPixels: 40_000_000 });
    const meta = await img.metadata();
    if (!meta.width || !meta.height || meta.width < 32 || meta.height < 16) throw new Error("too small");
    png = await img.trim({ threshold: 2 }).resize({ width: 800, height: 400, fit: "inside", withoutEnlargement: !isSvg }).png().toBuffer();
  } catch {
    throw new HttpError(400, "We couldn't read that image. Try a PNG with a transparent background.");
  }

  const path = await uploadPng(`brands/${row.id}/logo-${Date.now()}.png`, png);
  const profile = { ...(row.profile as BrandProfile), logoUrl: path };
  const { error } = await supabaseAdmin().from("brands").update({ profile }).eq("id", row.id);
  if (error) throw new Error(error.message);
  const urls = await signedUrls([path]);
  return json({ logoUrl: path, logoSignedUrl: urls[path] ?? null });
});
