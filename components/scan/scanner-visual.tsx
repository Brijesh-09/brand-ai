"use client";

import { motion } from "motion/react";

/** Animated "reading your website" illustration. Purely decorative; progress comes from real job steps. */
export function ScannerVisual({ domain, stage }: { domain: string; stage: number }) {
  const chips = [
    { label: "Pages", at: 1 },
    { label: "Logo", at: 2 },
    { label: "Colors", at: 2 },
    { label: "Fonts", at: 2 },
    { label: "Voice", at: 3 },
    { label: "Audience", at: 3 },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="absolute -inset-8 rounded-full bg-gradient-brand opacity-[0.12] blur-3xl" />
      <div className="relative overflow-hidden rounded-2xl border border-border bg-background shadow-[0_24px_60px_-24px_rgba(40,20,90,0.35)]">
        <div className="flex items-center gap-2 border-b border-border/70 bg-muted/40 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-3 truncate rounded-md bg-background px-2.5 py-0.5 text-xs text-muted-foreground">{domain}</span>
        </div>
        <div className="relative space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div className="h-4 w-20 rounded bg-foreground/80" />
            <div className="flex gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-2 w-10 rounded-full bg-muted-foreground/20" />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-[1.3fr_1fr] gap-4 pt-2">
            <div className="space-y-2.5">
              <div className="h-5 w-[92%] rounded bg-foreground/15" />
              <div className="h-5 w-[70%] rounded bg-foreground/15" />
              <div className="h-2.5 w-[95%] rounded bg-muted-foreground/15" />
              <div className="h-2.5 w-[80%] rounded bg-muted-foreground/15" />
              <div className="mt-3 h-7 w-24 rounded-lg bg-brand/30" />
            </div>
            <div className="rounded-xl bg-gradient-to-br from-muted to-muted-foreground/20" />
          </div>
          <div className="grid grid-cols-3 gap-3 pt-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-muted" />
            ))}
          </div>
          <motion.div
            className="pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-brand/20 to-transparent"
            initial={{ top: "-30%" }}
            animate={{ top: ["-30%", "100%"] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="pointer-events-none absolute inset-x-0 h-px bg-brand/70 shadow-[0_0_14px_2px] shadow-brand/50"
            initial={{ top: "0%" }}
            animate={{ top: ["0%", "100%"] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {chips.map((c, i) => {
          const found = stage > c.at;
          return (
            <motion.span
              key={c.label}
              initial={false}
              animate={{ opacity: found ? 1 : 0.35, scale: found ? 1 : 0.96 }}
              transition={{ delay: found ? i * 0.06 : 0 }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${found ? "border-emerald-500/30 bg-emerald-50 text-emerald-700" : "border-border bg-background text-muted-foreground"}`}
            >
              {found ? "✓ " : ""}
              {c.label}
            </motion.span>
          );
        })}
      </div>
    </div>
  );
}
