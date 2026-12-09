import { handle, json } from "@/lib/http";
import { FORMATS, type SlideFile } from "@/lib/schemas";
import { peekViewer } from "@/lib/security/identity";
import { signedUrls } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Content library: generations with a cover thumbnail per concept. */
export const GET = handle(async (req: Request) => {
  const viewer = await peekViewer();
  if (!viewer) return json({ generations: [] });
  const limit = Math.min(60, Number(new URL(req.url).searchParams.get("limit") ?? 30) || 30);
  const col = viewer.kind === "user" ? "user_id" : "guest_id";
  const val = viewer.kind === "user" ? viewer.userId : viewer.guestId;
  const { data } = await supabaseAdmin()
    .from("generations")
    .select("id, format, topic, status, created_at, concepts(id, position, status, slides, direction)")
    .eq(col, val)
    // Reels aren't offered in this version; older reel generations stay hidden.
    .in("format", [...FORMATS])
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows = data ?? [];
  const coverOf = (s?: SlideFile) => s?.path;
  const covers = rows.flatMap((g) => (g.concepts as { slides: SlideFile[] }[]).map((c) => coverOf(c.slides?.[0])).filter(Boolean) as string[]);
  const urls = await signedUrls(covers).catch(() => ({}) as Record<string, string>);
  return json({
    generations: rows.map((g) => ({
      id: g.id,
      format: g.format,
      topic: g.topic,
      status: g.status,
      createdAt: g.created_at,
      concepts: (g.concepts as { id: string; position: number; status: string; slides: SlideFile[]; direction: { name?: string } | null }[])
        .sort((a, b) => a.position - b.position)
        .map((c) => ({ id: c.id, status: c.status, name: c.direction?.name ?? null, cover: coverOf(c.slides?.[0]) ? urls[coverOf(c.slides[0])!] ?? null : null, slideCount: c.slides?.length ?? 0 })),
    })),
  });
});
