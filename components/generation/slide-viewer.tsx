"use client";

import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { SlideFile } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export function SlideViewer({ slides, alt, index, onIndex, vertical = false }: { slides: SlideFile[]; alt: string; index: number; onIndex: (i: number) => void; vertical?: boolean }) {
  const frame = vertical ? "aspect-[9/16] max-w-[360px]" : "aspect-[4/5] max-w-[520px]";
  const [dir, setDir] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const total = slides.length;
  const go = (i: number) => {
    if (i < 0 || i >= total) return;
    setDir(i > index ? 1 : -1);
    onIndex(i);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea")) return;
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const slide = slides[index];
  return (
    <div>
      <div className={cn("group relative mx-auto w-full overflow-hidden rounded-[1.75rem] bg-muted shadow-[0_30px_80px_-30px_rgba(20,10,50,0.45)] ring-1 ring-black/5", frame)}>
        {!loaded[slide?.path] ? <div className="shimmer absolute inset-0" /> : null}
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          {slide?.kind === "video" && slide.url ? (
            <motion.video
              key={slide.path}
              src={slide.url}
              poster={slide.posterUrl}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              autoPlay
              muted
              loop
              playsInline
              controls
              onLoadedData={() => setLoaded((l) => ({ ...l, [slide.path]: true }))}
              className="absolute inset-0 size-full object-cover"
            />
          ) : slide?.url ? (
            <motion.img
              key={slide.path}
              src={slide.url}
              alt={`${alt}${total > 1 ? `, slide ${index + 1} of ${total}` : ""}`}
              custom={dir}
              initial={{ opacity: 0, x: dir * 60 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -60 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              drag={total > 1 ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60) go(index + 1);
                else if (info.offset.x > 60) go(index - 1);
              }}
              onLoad={() => setLoaded((l) => ({ ...l, [slide.path]: true }))}
              className="absolute inset-0 size-full cursor-grab object-cover active:cursor-grabbing"
              draggable={false}
            />
          ) : null}
        </AnimatePresence>
        <button onClick={() => setZoom(true)} aria-label="View full size" className="glass absolute right-3 top-3 grid size-9 place-items-center rounded-full opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100">
          <Maximize2 className="size-4" />
        </button>
        {total > 1 ? (
          <>
            <button onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous slide" className="glass absolute left-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full shadow transition hover:scale-105 disabled:opacity-0">
              <ChevronLeft className="size-5" />
            </button>
            <button onClick={() => go(index + 1)} disabled={index === total - 1} aria-label="Next slide" className="glass absolute right-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full shadow transition hover:scale-105 disabled:opacity-0">
              <ChevronRight className="size-5" />
            </button>
          </>
        ) : null}
      </div>

      {total > 1 ? (
        <div className={cn("mx-auto mt-4 flex justify-center gap-2", vertical ? "max-w-[360px]" : "max-w-[520px]")}>
          {slides.map((s, i) => (
            <button
              key={s.path}
              onClick={() => go(i)}
              aria-label={`Slide ${i + 1}`}
              className={cn("relative w-14 overflow-hidden", vertical ? "aspect-[9/16]" : "aspect-[4/5]", " rounded-lg ring-2 ring-offset-2 ring-offset-background transition-all", i === index ? "ring-foreground" : "ring-transparent opacity-60 hover:opacity-100")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.url ? <img src={s.url} alt="" className="size-full object-cover" /> : null}
            </button>
          ))}
        </div>
      ) : null}

      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent className="max-w-[min(92vw,720px)] border-0 bg-transparent p-0 shadow-none sm:max-w-[min(92vw,720px)]" showCloseButton>
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {slide?.url ? <img src={slide.url} alt={alt} className="max-h-[88vh] w-full rounded-2xl object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
