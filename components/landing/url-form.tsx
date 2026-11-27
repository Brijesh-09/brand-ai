"use client";

import { ArrowRight, Globe, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

function looksLikeUrl(v: string) {
  const s = v.trim();
  if (!s) return "Enter your website address.";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!u.hostname.includes(".") || /\s/.test(s)) return "That doesn't look like a website address.";
    return null;
  } catch {
    return "That doesn't look like a website address.";
  }
}

export function UrlForm({ size = "lg", autoFocus = false }: { size?: "lg" | "md"; autoFocus?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = looksLikeUrl(value);
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      const { jobId } = await api<{ jobId: string }>("/api/scan", { method: "POST", json: { url: value.trim() } });
      router.push(`/scan/${jobId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full" noValidate>
      <div
        className={cn(
          "group relative flex items-center gap-2 rounded-2xl border bg-background p-2 shadow-[0_1px_0_rgba(0,0,0,0.04),0_12px_40px_-12px_rgba(60,40,120,0.25)] transition-all duration-300",
          "focus-within:border-brand/50 focus-within:shadow-[0_0_0_4px_color-mix(in_oklch,var(--brand)_14%,transparent),0_16px_50px_-12px_rgba(60,40,120,0.35)]",
          error ? "border-destructive/50" : "border-border",
        )}
      >
        <Globe className={cn("ml-3 shrink-0 text-muted-foreground transition-colors group-focus-within:text-brand", size === "lg" ? "size-5" : "size-4")} />
        <input
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          aria-label="Your business website"
          aria-invalid={!!error}
          placeholder="yourbusiness.com"
          className={cn("min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/60", size === "lg" ? "h-12 text-lg" : "h-10 text-base")}
        />
        <button
          type="submit"
          disabled={busy}
          className={cn(
            "relative inline-flex shrink-0 items-center gap-2 overflow-hidden rounded-xl bg-foreground font-medium text-background transition-all hover:gap-3 hover:shadow-lg active:scale-[0.98] disabled:opacity-80",
            size === "lg" ? "h-12 px-5 text-[15px]" : "h-10 px-4 text-sm",
          )}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          <span className="hidden sm:inline">{busy ? "Starting scan" : "Analyze my brand"}</span>
          <span className="sm:hidden">{busy ? "Starting" : "Analyze"}</span>
          {!busy ? <ArrowRight className="size-4" /> : null}
        </button>
      </div>
      <AnimatePresence>
        {error ? (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2.5 pl-2 text-sm text-destructive" role="alert">
            {error}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </form>
  );
}
