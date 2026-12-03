"use client";

import { Check, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const BENEFITS = [
  "Save your brand profile and reuse it anytime",
  "Three distinct creative concepts per request",
  "Carousels, 9:16 stories and motion reels",
  "Regenerate any concept you don't love",
  "A content library with every design you've made",
];

export function SignupPrompt({ reason, className, onClose }: { reason: "limit" | "feature"; className?: string; onClose?: () => void }) {
  const pathname = usePathname();
  const next = encodeURIComponent(pathname.startsWith("/create") ? "/dashboard" : pathname);
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={cn("relative overflow-hidden rounded-3xl bg-foreground p-7 text-background sm:p-9", className)}
    >
      <div className="absolute -right-16 -top-20 size-64 rounded-full bg-brand/50 blur-3xl" />
      <div className="absolute -bottom-24 left-10 size-56 rounded-full bg-brand-2/30 blur-3xl" />
      {onClose && reason === "feature" ? (
        <button onClick={onClose} aria-label="Dismiss" className="absolute right-4 top-4 rounded-full p-1.5 text-background/60 transition hover:bg-background/10 hover:text-background">
          <X className="size-4" />
        </button>
      ) : null}
      <div className="relative grid gap-8 md:grid-cols-[1.2fr_1fr] md:items-center">
        <div>
          <p className="text-sm font-medium text-background/60">{reason === "limit" ? "You've used your free posts" : "Available with a free account"}</p>
          <h3 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {reason === "limit" ? "Love what you see? Keep creating with a free account." : "Unlock carousels, stories, reels and your content library."}
          </h3>
          <p className="mt-3 text-background/70">Your brand profile and the posts you've made come with you. It takes 20 seconds.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/login?mode=signup&next=${next}`} className={cn(buttonVariants(), "h-11 rounded-full bg-background px-6 text-foreground hover:bg-background/90")}>
              Create free account
            </Link>
            <Link href={`/login?next=${next}`} className={cn(buttonVariants({ variant: "ghost" }), "h-11 rounded-full px-5 text-background hover:bg-background/10 hover:text-background")}>
              I have an account
            </Link>
          </div>
        </div>
        <ul className="space-y-2.5">
          {BENEFITS.map((b, i) => (
            <motion.li key={b} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.06 }} className="flex items-start gap-2.5 text-[15px]">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-background/15">
                <Check className="size-3" strokeWidth={3} />
              </span>
              {b}
            </motion.li>
          ))}
        </ul>
      </div>
    </motion.div>
  );
}
