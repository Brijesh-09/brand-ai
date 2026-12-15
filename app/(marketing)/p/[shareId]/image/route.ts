import sharp from "sharp";
import { handle, HttpError } from "@/lib/http";
import { sharedSlidePath } from "@/lib/share";
import { downloadFile } from "@/lib/storage";

const CARD = { width: 1200, height: 630 };

/** A shared slide as a light JPEG. `?card=1` fits the whole design inside a landscape link preview. */
export const GET = handle(async (req: Request, ctx: RouteContext<"/p/[shareId]/image">) => {
  const { shareId } = await ctx.params;
  const params = new URL(req.url).searchParams;
  const path = await sharedSlidePath(shareId, Math.max(1, Number.parseInt(params.get("slide") ?? "1", 10) || 1));
  if (!path) throw new HttpError(404, "This link is no longer available.");
  const png = await downloadFile(path);

  let out: Buffer;
  if (params.get("card")) {
    const [backdrop, post] = await Promise.all([
      sharp(png).resize(CARD.width, CARD.height, { fit: "cover" }).blur(40).modulate({ brightness: 0.85 }).toBuffer(),
      sharp(png).resize({ height: CARD.height - 48 }).toBuffer(),
    ]);
    out = await sharp(backdrop).composite([{ input: post, gravity: "center" }]).jpeg({ quality: 84 }).toBuffer();
  } else {
    out = await sharp(png).jpeg({ quality: 88 }).toBuffer();
  }
  return new Response(new Uint8Array(out), {
    // Short cache, so a link that is turned off stops working within minutes.
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=300, s-maxage=300" },
  });
});
