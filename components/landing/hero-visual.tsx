"use client";

import { motion } from "motion/react";
import Image from "next/image";

const ease = [0.22, 1, 0.36, 1] as const;

/**
 * Original concepts for made-up shops, typeset by our own design engine (no real brands).
 * The side posts are 4:5 and the front one is a 9:16 story. Images live in public/hero.
 */
const POSTS = [
  { src: "/hero/tee.webp", w: 640, h: 800, place: "left-0 top-[15%] w-[34%]", from: -10, to: -4, delay: 0.15, float: "[animation-delay:-2s]" },
  { src: "/hero/run.webp", w: 640, h: 800, place: "right-0 top-[9%] w-[34%]", from: 10, to: 4, delay: 0.3, float: "[animation-delay:-4s]" },
  { src: "/hero/christmas.webp", w: 640, h: 1138, place: "left-[32.5%] top-[4%] w-[35%]", from: 0, to: 0, delay: 0.45, float: "" },
];

export function HeroVisual() {
  return (
    <div className="relative mx-auto aspect-[6/5] w-full max-w-[540px] select-none" aria-hidden>
      <div className="absolute inset-x-16 top-20 h-64 rounded-full bg-brand opacity-[0.14] blur-3xl" />

      {POSTS.map((p) => (
        <motion.div
          key={p.src}
          initial={{ opacity: 0, y: 30, rotate: p.from }}
          animate={{ opacity: 1, y: 0, rotate: p.to }}
          transition={{ duration: 0.9, ease, delay: p.delay }}
          className={`absolute ${p.place}`}
        >
          <div className={`animate-float overflow-hidden rounded-2xl shadow-[0_24px_60px_-20px_rgba(40,25,10,0.5)] ring-1 ring-black/5 ${p.float}`}>
            <Image src={p.src} alt="" width={p.w} height={p.h} loading="eager" sizes="(min-width: 640px) 190px, 34vw" className="h-auto w-full" draggable={false} />
          </div>
        </motion.div>
      ))}

      {/* Brand chip */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.8 }} className="absolute inset-x-0 bottom-0 flex justify-center">
        <div className="glass flex items-center gap-3 whitespace-nowrap rounded-2xl border border-border/70 px-4 py-3 shadow-xl">
          <div className="flex -space-x-1.5">
            {["#8e1b24", "#151515", "#4f6449", "#f6f0e2"].map((c) => (
              <span key={c} className="size-6 rounded-full border-2 border-white shadow-sm" style={{ background: c }} />
            ))}
          </div>
          <div className="text-left leading-tight">
            <div className="text-[13px] font-semibold">One tool, any brand</div>
            <div className="text-[11px] text-muted-foreground">Posts · Carousels · Stories</div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
