"use client";

import { Check, Loader2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { JobView } from "@/lib/client/types";
import { cn } from "@/lib/utils";

export function StepList({ steps }: { steps: JobView["steps"] }) {
  return (
    <ol className="space-y-1">
      {steps.map((s, i) => (
        <motion.li
          key={s.key}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.05 }}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-500",
            s.status === "active" && "bg-brand/[0.06]",
          )}
        >
          <span className="relative grid size-6 shrink-0 place-items-center">
            <AnimatePresence mode="popLayout" initial={false}>
              {s.status === "done" ? (
                <motion.span key="done" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 22 }} className="grid size-6 place-items-center rounded-full bg-emerald-500 text-white">
                  <Check className="size-3.5" strokeWidth={3} />
                </motion.span>
              ) : s.status === "active" ? (
                <motion.span key="active" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid size-6 place-items-center rounded-full bg-brand/15 text-brand">
                  <Loader2 className="size-3.5 animate-spin" strokeWidth={3} />
                </motion.span>
              ) : s.status === "failed" ? (
                <motion.span key="failed" initial={{ scale: 0 }} animate={{ scale: 1 }} className="grid size-6 place-items-center rounded-full bg-destructive text-white">
                  <X className="size-3.5" strokeWidth={3} />
                </motion.span>
              ) : (
                <motion.span key="pending" className="size-2 rounded-full bg-muted-foreground/25" />
              )}
            </AnimatePresence>
          </span>
          <span
            className={cn(
              "text-[15px] transition-colors duration-300",
              s.status === "pending" && "text-muted-foreground/70",
              s.status === "active" && "font-medium text-foreground",
              s.status === "done" && "text-foreground/80",
              s.status === "failed" && "text-destructive",
            )}
          >
            {s.label}
            {s.status === "active" ? <span className="ml-0.5 inline-block animate-pulse">…</span> : null}
          </span>
        </motion.li>
      ))}
    </ol>
  );
}

export function stepProgress(steps: JobView["steps"], status: JobView["status"]) {
  if (status === "succeeded") return 100;
  if (!steps.length) return 4;
  const done = steps.filter((s) => s.status === "done").length;
  const active = steps.some((s) => s.status === "active") ? 0.45 : 0;
  return Math.max(4, Math.round(((done + active) / steps.length) * 100));
}
