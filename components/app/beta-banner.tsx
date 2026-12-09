import { Sparkles } from "lucide-react";

/** Site-wide notice while the product is in its free beta. */
export function BetaBanner() {
  return (
    <div role="status" className="relative z-50 border-b border-brand/20 bg-brand/10 px-4 py-2 text-center text-[13px] leading-snug text-foreground">
      <span className="inline-flex items-center gap-1.5">
        <Sparkles className="size-3.5 shrink-0 text-brand" aria-hidden />
        <span>
          <span className="font-semibold">PhiCanvas is in beta.</span> Everything is free while we test, so expect some delays when creating content.
        </span>
      </span>
    </div>
  );
}
