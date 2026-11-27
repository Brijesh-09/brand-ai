/**
 * Live provider check without Supabase: generates one image with the configured provider,
 * decodes/validates it and writes it to disk.
 *   npm run test:image -- /tmp/out "a cozy candle on a linen table, warm light"
 */
import fs from "node:fs";
import path from "node:path";
import { decodeImage } from "@/lib/images/decode";
import { imageProvider } from "@/lib/images/registry";

(async () => {
  const out = process.argv[2] ?? ".";
  const prompt = process.argv[3] ?? "Moody still life of a hand-poured soy candle on a linen cloth, warm window light, shallow depth of field, calm negative space in the lower third. No text.";
  const provider = imageProvider();
  provider.assertConfigured();
  const size = provider.normalizeSize(1080, 1350);
  console.log(`provider=${provider.name} model=${provider.model} size=${size.width}x${size.height}`);
  const t = Date.now();
  const raw = await provider.generate({ prompt, ...size });
  const img = await decodeImage(raw);
  const file = path.join(out, `test-image.${img.mime.split("/")[1]}`);
  fs.writeFileSync(file, img.data);
  console.log(`ok in ${Date.now() - t}ms → ${file} (${img.mime}, ${img.width}x${img.height}, ${img.data.length} bytes)`);
})().catch((err) => {
  console.error("FAILED:", err.code ?? "", err.message);
  process.exit(1);
});
