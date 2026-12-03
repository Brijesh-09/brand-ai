"use client";

import { motion } from "motion/react";

const ease = [0.22, 1, 0.36, 1] as const;

function Bar({ w, className = "" }: { w: string; className?: string }) {
  return <div className={`h-2 rounded-full ${className}`} style={{ width: w }} />;
}

/** Illustrative layout families (abstract mockups, not generated output). */
export function HeroVisual() {
  return (
    <div className="relative mx-auto h-[440px] w-full max-w-[520px] select-none" aria-hidden>
      <div className="absolute inset-x-16 top-20 h-64 rounded-full bg-brand opacity-[0.14] blur-3xl" />

      {/* Split layout */}
      <motion.div
        initial={{ opacity: 0, y: 30, rotate: -10 }}
        animate={{ opacity: 1, y: 0, rotate: -8 }}
        transition={{ duration: 0.9, ease, delay: 0.15 }}
        className="absolute left-2 top-14 w-[190px] sm:left-6"
      >
        <div className="animate-float overflow-hidden rounded-2xl border border-black/5 bg-white shadow-2xl [animation-delay:-2s]" style={{ aspectRatio: "4/5" }}>
          <div className="h-[56%] bg-[linear-gradient(140deg,#f3e3cf,#c9a27e_60%,#7a5a3e)]">
            <div className="m-3 h-3 w-12 rounded bg-white/90" />
          </div>
          <div className="h-1.5 bg-[#E8B04B]" />
          <div className="space-y-2 bg-[#F7F3EE] p-3">
            <Bar w="40%" className="bg-[#2F5D50]/60" />
            <Bar w="90%" className="h-3 bg-[#1E2421]" />
            <Bar w="70%" className="h-3 bg-[#1E2421]" />
            <div className="mt-2 h-5 w-20 rounded-full bg-[#E8B04B]" />
          </div>
        </div>
      </motion.div>

      {/* Bold layout */}
      <motion.div
        initial={{ opacity: 0, y: 30, rotate: 10 }}
        animate={{ opacity: 1, y: 0, rotate: 7 }}
        transition={{ duration: 0.9, ease, delay: 0.3 }}
        className="absolute right-2 top-6 w-[190px] sm:right-6"
      >
        <div className="animate-float relative overflow-hidden rounded-2xl bg-[#1d1b18] p-4 shadow-2xl [animation-delay:-4s]" style={{ aspectRatio: "4/5" }}>
          <div className="absolute -right-12 -top-12 size-40 rounded-full bg-white/10" />
          <div className="absolute right-4 top-8 size-16 rounded-full border-4 border-[#ff7a4d] bg-[linear-gradient(140deg,#f3c9a8,#8a4b2e)]" />
          <div className="absolute bottom-4 left-4 right-4 space-y-2">
            <Bar w="35%" className="bg-[#ff7a4d]" />
            <Bar w="95%" className="h-4 bg-white" />
            <Bar w="80%" className="h-4 bg-white" />
            <Bar w="60%" className="h-4 bg-white" />
          </div>
        </div>
      </motion.div>

      {/* Immersive layout (front) */}
      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 1, ease, delay: 0.45 }}
        className="absolute left-1/2 top-10 w-[190px] -translate-x-1/2"
      >
        <div className="animate-float relative overflow-hidden rounded-[22px] shadow-[0_30px_80px_-20px_rgba(40,25,10,0.55)]" style={{ aspectRatio: "9/16" }}>
          <div className="absolute inset-0 bg-[linear-gradient(160deg,#ffd2b8,#e8774f_45%,#3a1f14)]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_35%,rgba(30,14,8,0.9))]" />
          <div className="absolute left-4 top-4 h-4 w-14 rounded bg-white/90" />
          <div className="absolute left-1/2 top-[38%] grid size-11 -translate-x-1/2 place-items-center rounded-full bg-white/25 backdrop-blur">
            <div className="ml-0.5 size-0 border-y-[7px] border-l-[11px] border-y-transparent border-l-white" />
          </div>
          <div className="absolute inset-x-4 top-3 flex gap-1">
            <span className="h-[3px] flex-1 rounded-full bg-white" />
            <span className="h-[3px] flex-1 rounded-full bg-white/40" />
            <span className="h-[3px] flex-1 rounded-full bg-white/40" />
          </div>
          <div className="absolute bottom-4 left-4 right-4 space-y-2">
            <div className="h-4 w-16 rounded-full bg-[#ffb48f]" />
            <Bar w="92%" className="h-4 bg-white" />
            <Bar w="74%" className="h-4 bg-white" />
            <Bar w="85%" className="mt-1 bg-white/70" />
          </div>
        </div>
      </motion.div>

      {/* Brand chip */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease, delay: 0.8 }}
        className="glass absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-border/70 px-4 py-3 shadow-xl"
      >
        <div className="flex -space-x-1.5">
          {["#e8774f", "#1d1b18", "#c9a27e", "#f6f1ea"].map((c) => (
            <span key={c} className="size-6 rounded-full border-2 border-white shadow-sm" style={{ background: c }} />
          ))}
        </div>
        <div className="text-left leading-tight">
          <div className="text-[13px] font-semibold">Brand profile ready</div>
          <div className="text-[11px] text-muted-foreground">Posts · Carousels · Stories · Reels</div>
        </div>
      </motion.div>
    </div>
  );
}
