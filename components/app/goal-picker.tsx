"use client";

import { Check, HeartHandshake, MessageCircleHeart, Rocket, ShoppingBag } from "lucide-react";
import { motion } from "motion/react";
import { GOALS, type GoalId } from "@/lib/goals";
import { cn } from "@/lib/utils";

const ICONS: Record<GoalId, typeof Rocket> = {
  sales: ShoppingBag,
  reach: Rocket,
  engagement: MessageCircleHeart,
  trust: HeartHandshake,
};

export function GoalPicker({ value, onChange, disabled }: { value: GoalId | null; onChange: (g: GoalId) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Main goal">
      {GOALS.map((g, i) => {
        const Icon = ICONS[g.id];
        const on = value === g.id;
        return (
          <motion.button
            key={g.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(g.id)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * i }}
            whileTap={{ scale: 0.97 }}
            className={cn(
              "relative flex items-center gap-2.5 rounded-2xl border bg-background px-3 py-2.5 text-left transition-all duration-200",
              on ? "border-brand shadow-[0_0_0_3px_color-mix(in_oklch,var(--brand)_16%,transparent)]" : "border-border hover:border-foreground/25",
            )}
          >
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl transition-colors", on ? "bg-brand text-white" : "bg-muted text-muted-foreground")}>
              {on ? <Check className="size-4" strokeWidth={3} /> : <Icon className="size-4" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium leading-tight">{g.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{g.hint}</span>
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
