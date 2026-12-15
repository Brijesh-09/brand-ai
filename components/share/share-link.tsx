"use client";

import { ExternalLink, Loader2, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/generation/copy-button";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/** Creates a public page for one design, and lets its owner copy, open or turn off the link. */
export function ShareLink({ conceptId, shareId, onChange }: { conceptId: string; shareId: string | null; onChange: (shareId: string | null) => void }) {
  const [busy, setBusy] = useState(false);

  async function set(on: boolean) {
    setBusy(true);
    try {
      const r = await api<{ shareId: string | null }>(`/api/concepts/${conceptId}/share`, { method: on ? "POST" : "DELETE" });
      onChange(r.shareId);
      if (!on) toast("Link turned off");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!shareId) {
    return (
      <button onClick={() => set(true)} disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-full px-4")}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />} Share link
      </button>
    );
  }

  const url = `${window.location.origin}/p/${shareId}`;
  return (
    <div className="basis-full rounded-2xl border border-border/70 bg-background p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input readOnly value={url} aria-label="Public link" onFocus={(e) => e.currentTarget.select()} className="h-8 min-w-0 flex-1 basis-full truncate sm:basis-48 rounded-lg bg-muted px-3 text-[13px] outline-none" />
        <CopyButton text={url} label="Link" />
        <a href={url} target="_blank" rel="noopener" aria-label="Open public page" className="grid size-8 place-items-center rounded-full border border-border transition hover:border-foreground/30">
          <ExternalLink className="size-3.5" />
        </a>
      </div>
      <p className="mt-2 px-1 text-xs text-muted-foreground">
        Anyone with this link can see the design and caption.{" "}
        <button onClick={() => set(false)} disabled={busy} className="underline underline-offset-2 hover:text-foreground">
          Turn off
        </button>
      </p>
    </div>
  );
}
