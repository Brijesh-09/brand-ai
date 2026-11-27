import "server-only";
import sharp from "sharp";
import { ImageGenerationError } from "./types";

const MAX_BYTES = 20 * 1024 * 1024;
const FORMATS = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" } as const;

/** Decode a base64 (optionally data-URL) image, then verify it is a real, sane raster image. */
export async function decodeImage(input: { base64?: string; bytes?: Buffer }) {
  let buf: Buffer;
  if (input.bytes) buf = input.bytes;
  else if (input.base64) {
    const raw = input.base64.trim().replace(/^data:image\/[a-z+.-]+;base64,/i, "").replace(/\s+/g, "");
    if (!raw || raw.length % 4 === 1 || !/^[A-Za-z0-9+/_-]+=*$/.test(raw)) {
      throw new ImageGenerationError("invalid_image", "Provider returned malformed base64 image data.");
    }
    buf = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  } else {
    throw new ImageGenerationError("invalid_image", "Provider returned no image.");
  }
  if (buf.length < 100) throw new ImageGenerationError("invalid_image", "Provider returned an empty image.");
  if (buf.length > MAX_BYTES) throw new ImageGenerationError("invalid_image", "Provider returned an image that is too large.");

  try {
    const meta = await sharp(buf, { limitInputPixels: 50_000_000 }).metadata();
    const mime = FORMATS[meta.format as keyof typeof FORMATS];
    if (!mime || !meta.width || !meta.height) throw new Error(`unsupported format ${meta.format}`);
    if (meta.width < 256 || meta.height < 256) throw new Error("image too small");
    return { data: buf, mime, width: meta.width, height: meta.height };
  } catch (err) {
    throw new ImageGenerationError("invalid_image", `Generated image could not be decoded: ${(err as Error).message}`);
  }
}
