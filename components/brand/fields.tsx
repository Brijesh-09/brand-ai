"use client";

import { Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Borderless text that reveals itself as an input on hover/focus. */
export function InlineText({ value, onChange, className, placeholder, maxLength = 200, ariaLabel }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string; maxLength?: number; ariaLabel: string }) {
  return (
    <input
      aria-label={ariaLabel}
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "w-full rounded-lg bg-transparent px-2 py-1 -mx-2 outline-none transition-colors hover:bg-foreground/[0.035] focus:bg-background focus:ring-2 focus:ring-brand/30",
        className,
      )}
    />
  );
}

export function AutoTextarea({ value, onChange, className, placeholder, maxLength = 1200, ariaLabel }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string; maxLength?: number; ariaLabel: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      rows={1}
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "-mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-lg bg-transparent px-2 py-1 leading-relaxed outline-none transition-colors hover:bg-foreground/[0.035] focus:bg-background focus:ring-2 focus:ring-brand/30",
        className,
      )}
    />
  );
}

export function ListEditor({ items, onChange, placeholder, max = 10, ariaLabel }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; max?: number; ariaLabel: string }) {
  return (
    <div className="space-y-1.5">
      <AnimatePresence initial={false}>
        {items.map((item, i) => (
          <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="group flex items-start gap-2">
            <span className="mt-[11px] size-1.5 shrink-0 rounded-full bg-brand/60" />
            <AutoTextarea ariaLabel={`${ariaLabel} ${i + 1}`} value={item} maxLength={200} onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} className="text-[15px]" />
            <button type="button" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))} className="mt-1 rounded-md p-1 text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus:opacity-100 group-hover:opacity-100">
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      {items.length < max ? (
        <button type="button" onClick={() => onChange([...items, ""])} className="ml-3.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-muted-foreground transition hover:text-foreground">
          <Plus className="size-3.5" /> {placeholder}
        </button>
      ) : null}
    </div>
  );
}

export function ChipEditor({ items, onChange, max = 8 }: { items: string[]; onChange: (v: string[]) => void; max?: number }) {
  const [draft, setDraft] = useState("");
  function add() {
    const v = draft.trim();
    if (v && !items.includes(v) && items.length < max) onChange([...items, v]);
    setDraft("");
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <AnimatePresence initial={false}>
        {items.map((c) => (
          <motion.span key={c} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="group inline-flex items-center gap-1 rounded-full border border-border bg-background py-1 pl-3 pr-1.5 text-sm shadow-sm">
            {c}
            <button type="button" aria-label={`Remove ${c}`} onClick={() => onChange(items.filter((x) => x !== c))} className="rounded-full p-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground">
              <X className="size-3" />
            </button>
          </motion.span>
        ))}
      </AnimatePresence>
      {items.length < max ? (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 40))}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder="Add trait"
          aria-label="Add personality trait"
          className="h-8 w-28 rounded-full border border-dashed border-border bg-transparent px-3 text-sm outline-none transition focus:border-brand/50"
        />
      ) : null}
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(value);
  }
  return (
    <div className="group">
      <label className="relative block cursor-pointer overflow-hidden rounded-2xl border border-black/5 shadow-sm transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:shadow-md" style={{ background: value }}>
        <span className="block aspect-[4/3]" />
        <input type="color" aria-label={`${label} color`} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <div className="mt-2 text-xs font-medium text-muted-foreground">{label}</div>
      <input
        aria-label={`${label} hex`}
        value={text}
        onChange={(e) => {
          const v = e.target.value.toUpperCase();
          setText(v);
          if (/^#[0-9A-F]{6}$/.test(v)) onChange(v);
        }}
        onBlur={() => setText(value)}
        className="-mx-1 w-full rounded px-1 font-mono text-sm uppercase outline-none hover:bg-foreground/[0.04] focus:ring-2 focus:ring-brand/30"
      />
    </div>
  );
}

export function FontPreview({ family, sample, weight = 700, className }: { family: string; sample: string; weight?: number; className?: string }) {
  const fam = encodeURIComponent(family.trim()).replace(/%20/g, "+");
  return (
    <>
      {family.trim() ? <link rel="stylesheet" precedence="default" href={`https://fonts.googleapis.com/css2?family=${fam}:wght@400;700;800&display=swap`} /> : null}
      <div className={className} style={{ fontFamily: `'${family}', ui-sans-serif, system-ui`, fontWeight: weight }}>
        {sample}
      </div>
    </>
  );
}
