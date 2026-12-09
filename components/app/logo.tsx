import Link from "next/link";
import { APP_NAME } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/**
 * PhiCanvas mark: a geometric φ (the golden ratio, the proportion behind good layouts) drawn on an
 * ink canvas tile — a coral ring crossed by a single vertical stroke.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-foreground" />
      <circle cx="16" cy="16" r="7.2" fill="none" strokeWidth="3.2" className="stroke-brand" />
      <rect x="14.6" y="5" width="2.8" height="22" rx="1.4" className="fill-background" />
    </svg>
  );
}

/** "Phi" + "Canvas": the second half set lighter so the name reads at a glance. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("text-[17px] tracking-[-0.02em]", className)}>
      <span className="font-semibold">Phi</span>
      <span className="font-normal text-foreground/80">Canvas</span>
    </span>
  );
}

export function AppLogo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("group flex items-center gap-2.5", className)} aria-label={`${APP_NAME} home`}>
      <LogoMark className="transition-transform duration-300 group-hover:-rotate-6" />
      <Wordmark />
    </Link>
  );
}
