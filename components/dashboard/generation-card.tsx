"use client";

import { Clapperboard, GalleryHorizontalEnd, Loader2, Play, Smartphone, Square } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { LibraryItem } from "./types";

const FORMAT_META = {
  single: { label: "Single post", icon: Square },
  carousel: { label: "Carousel", icon: GalleryHorizontalEnd },
  story: { label: "Story", icon: Smartphone },
  reel: { label: "Reel", icon: Clapperboard },
} as const;

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function GenerationCard({ g, index = 0 }: { g: LibraryItem; index?: number }) {
  const covers = g.concepts.filter((c) => c.cover).slice(0, 3);
  const busy = g.status === "queued" || g.status === "running";
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
      <Link href={`/create/${g.id}`} className="group block rounded-3xl border border-border/70 bg-background p-3 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted/60">
          {g.format === "reel" && covers.length ? (
            <span className="glass absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-full shadow">
              <Play className="size-3.5 fill-current" />
            </span>
          ) : null}
          {covers.length ? (
            <div className="absolute inset-0 flex items-center justify-center">
              {covers.map((c, i) => {
                const offset = i - (covers.length - 1) / 2;
                return (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={c.id}
                    src={c.cover!}
                    alt={c.name ?? ""}
                    className="absolute h-[82%] rounded-xl object-cover shadow-lg ring-1 ring-black/5 transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    style={{ aspectRatio: g.format === "story" || g.format === "reel" ? "9/16" : "4/5", transform: `translateX(${offset * 38}%) rotate(${offset * 5}deg)`, zIndex: i === Math.floor(covers.length / 2) ? 3 : 1 }}
                  />
                );
              })}
            </div>
          ) : (
            <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
              {busy ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" /> Designing…
                </span>
              ) : (
                "No preview"
              )}
            </div>
          )}
        </div>
        <div className="px-1.5 pb-1 pt-3">
          <div className="line-clamp-1 font-medium">{g.topic}</div>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            {(() => {
              const M = FORMAT_META[g.format] ?? FORMAT_META.single;
              return (
                <>
                  <M.icon className="size-3.5" /> {M.label}
                </>
              );
            })()}{" "}
            · {g.concepts.length} {g.concepts.length === 1 ? "concept" : "concepts"} · {timeAgo(g.createdAt)}
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
