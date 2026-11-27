"use client";

import { Check, Copy } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      toast.success(`${label} copied`);
      setTimeout(() => setDone(false), 1800);
    } catch {
      toast.error("Couldn't access the clipboard");
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium transition hover:border-foreground/30 hover:shadow-sm active:scale-95", className)}
    >
      <span className="relative grid size-3.5 place-items-center">
        <AnimatePresence mode="popLayout" initial={false}>
          {done ? (
            <motion.span key="c" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
              <Check className="size-3.5 text-emerald-600" strokeWidth={3} />
            </motion.span>
          ) : (
            <motion.span key="i" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
              <Copy className="size-3.5" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      {done ? "Copied" : `Copy ${label.toLowerCase()}`}
    </button>
  );
}
