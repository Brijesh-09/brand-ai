import { zipSync } from "fflate";
import { handle, HttpError } from "@/lib/http";
import type { ConceptDirection, SlideFile } from "@/lib/schemas";
import { peekViewer } from "@/lib/security/identity";
import { downloadFile } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { assertOwns } from "@/lib/views";

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "post";
}

/** Download one slide as PNG (?slide=1) or every slide as a ZIP (?format=zip). */
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/concepts/[id]/download">) => {
  const { id } = await ctx.params;
  const viewer = await peekViewer();
  if (!viewer) throw new HttpError(404, "We couldn't find that design.");
  const { data: concept } = await supabaseAdmin()
    .from("concepts")
    .select("id, slides, direction, generations(user_id, guest_id, topic)")
    .eq("id", id)
    .maybeSingle();
  const gen = assertOwns(concept?.generations as unknown as { user_id: string | null; guest_id: string | null; topic: string } | null, viewer, "design");
  const slides = (concept!.slides as SlideFile[]) ?? [];
  if (slides.length === 0) throw new HttpError(404, "This design isn't ready yet.");
  const base = slugify((concept!.direction as ConceptDirection | null)?.name ?? gen.topic);

  const params = new URL(req.url).searchParams;
  if (params.get("format") === "zip") {
    const files: Record<string, Uint8Array> = {};
    const bufs = await Promise.all(slides.map((s) => downloadFile(s.path)));
    bufs.forEach((b, i) => (files[`${base}-slide-${i + 1}.png`] = new Uint8Array(b)));
    const zip = zipSync(files, { level: 0 });
    return new Response(Buffer.from(zip), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${base}-carousel.zip"`, "cache-control": "private, no-store" },
    });
  }
  const n = Math.max(1, Math.min(slides.length, Number(params.get("slide") ?? 1) || 1));
  const file = slides[n - 1];
  // Reels: the MP4, or its cover frame with ?cover=1.
  const wantsCover = params.get("cover") === "1" && file.posterPath;
  const isVideo = file.kind === "video" && !wantsCover;
  const data = await downloadFile(wantsCover ? file.posterPath! : file.path);
  const ext = isVideo ? "mp4" : "png";
  const name = slides.length > 1 ? `${base}-slide-${n}.${ext}` : wantsCover ? `${base}-cover.png` : `${base}.${ext}`;
  return new Response(new Uint8Array(data), {
    headers: { "content-type": isVideo ? "video/mp4" : "image/png", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" },
  });
});
