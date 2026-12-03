"use client";

import { ArrowRight, ArrowUpRight, Images, Palette, Plus, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BrandChip } from "@/components/create/create-studio";
import { FontPreview } from "@/components/brand/fields";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireUser } from "@/hooks/use-require-user";
import { api } from "@/lib/client/api";
import type { BrandView } from "@/lib/client/types";
import { cn } from "@/lib/utils";
import { GenerationCard } from "./generation-card";
import type { LibraryItem } from "./types";

function Panel({ title, action, children, className, delay = 0 }: { title: string; action?: ReactNode; children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className={cn("rounded-3xl border border-border/70 bg-background p-6 shadow-sm", className)}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </motion.section>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {used} / {limit}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
        <motion.div className={cn("h-full rounded-full", pct >= 90 ? "bg-amber-500" : "bg-gradient-brand")} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      </div>
    </div>
  );
}

export function Dashboard() {
  const { ready, me } = useRequireUser();
  const [brand, setBrand] = useState<BrandView | null | undefined>(undefined);
  const [recent, setRecent] = useState<LibraryItem[] | null>(null);

  useEffect(() => {
    if (!ready) return;
    api<{ brand: BrandView | null }>("/api/brand").then((r) => setBrand(r.brand)).catch(() => setBrand(null));
    api<{ generations: LibraryItem[] }>("/api/generations?limit=6").then((r) => setRecent(r.generations)).catch(() => setRecent([]));
  }, [ready]);

  if (!ready || brand === undefined) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6">
        <Skeleton className="h-9 w-72" />
        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          <Skeleton className="h-72 rounded-3xl lg:col-span-2" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
      </div>
    );
  }

  const p = brand?.status === "ready" ? brand.profile : null;
  const usage = me?.usage;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-sm text-muted-foreground">Welcome back</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{p ? `${p.businessName} studio` : "Your studio"}</h1>
        </motion.div>
        {p ? (
          <Link href="/create" className={cn(buttonVariants(), "h-11 rounded-full px-6 text-[15px]")}>
            <Plus className="size-4" /> Create new content
          </Link>
        ) : null}
      </div>

      {!p ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-10 rounded-3xl border border-dashed border-border p-10 text-center">
          <Palette className="mx-auto size-7 text-muted-foreground" />
          <h2 className="mt-4 text-xl font-semibold">Set up your brand</h2>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">Scan your website and we'll build a brand profile that every post follows.</p>
          <Link href="/" className={cn(buttonVariants(), "mt-6 h-11 rounded-full px-6")}>
            Scan my website <ArrowRight className="size-4" />
          </Link>
        </motion.div>
      ) : (
        <div className="mt-8 grid gap-5 lg:grid-cols-3">
          <Panel
            title="Brand profile"
            className="lg:col-span-2"
            action={
              <Link href="/brand" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                Edit <ArrowUpRight className="size-3.5" />
              </Link>
            }
          >
            <div className="grid gap-6 sm:grid-cols-[1fr_auto]">
              <div className="min-w-0">
                <BrandChip brand={brand!} />
                <p className="mt-4 line-clamp-3 text-[15px] leading-relaxed text-muted-foreground">{p.description}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {p.personality.map((t) => (
                    <span key={t} className="rounded-full border border-border px-2.5 py-0.5 text-xs">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-4 sm:w-56">
                <div className="flex overflow-hidden rounded-xl ring-1 ring-black/5">
                  {Object.values(p.colors).map((c, i) => (
                    <span key={i} className="h-12 flex-1" style={{ background: c }} title={c} />
                  ))}
                </div>
                <div>
                  <FontPreview family={p.fonts.heading} sample="Aa Headline" weight={800} className="truncate text-2xl" />
                  <div className="text-xs text-muted-foreground">
                    {p.fonts.heading} · {p.fonts.body}
                  </div>
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="Usage this month" delay={0.05}>
            {usage?.kind === "user" ? (
              <div className="space-y-5">
                <Meter label="Generations" used={usage.posts.used} limit={usage.posts.limit} />
                {usage.regenerations ? <Meter label="Regenerations" used={usage.regenerations.used} limit={usage.regenerations.limit} /> : null}
                <p className="text-xs text-muted-foreground">Each generation creates 3 concepts. Limits reset on a rolling 30-day window during the beta.</p>
              </div>
            ) : (
              <Skeleton className="h-24" />
            )}
          </Panel>

          <Panel
            title="Suggested ideas"
            className="lg:col-span-1"
            delay={0.1}
            action={
              <Link href="/create" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                All <ArrowUpRight className="size-3.5" />
              </Link>
            }
          >
            <div className="-mx-2 space-y-1">
              {(brand?.ideas ?? []).slice(0, 5).map((i) => (
                <Link key={i.id} href={`/create?idea=${i.id}`} className="group flex items-start gap-3 rounded-xl px-2 py-2.5 transition hover:bg-muted/60">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium leading-snug">{i.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {i.pillar} · {({ single: "Single", carousel: "Carousel", story: "Story", reel: "Reel" } as Record<string, string>)[i.suggestedFormat] ?? "Single"}
                    </span>
                  </span>
                  <ArrowRight className="mt-0.5 size-4 shrink-0 -translate-x-1 text-muted-foreground opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
                </Link>
              ))}
              {!brand?.ideas?.length ? <p className="px-2 text-sm text-muted-foreground">Open Create to generate ideas.</p> : null}
            </div>
          </Panel>

          <Panel
            title="Recent content"
            className="lg:col-span-2"
            delay={0.15}
            action={
              <Link href="/library" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                Library <ArrowUpRight className="size-3.5" />
              </Link>
            }
          >
            {recent === null ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton className="h-56 rounded-3xl" />
                <Skeleton className="h-56 rounded-3xl" />
              </div>
            ) : recent.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {recent.slice(0, 4).map((g, i) => (
                  <GenerationCard key={g.id} g={g} index={i} />
                ))}
              </div>
            ) : (
              <div className="grid place-items-center rounded-2xl border border-dashed border-border py-12 text-center">
                <Images className="size-6 text-muted-foreground" />
                <p className="mt-3 text-sm text-muted-foreground">Your designs will appear here.</p>
                <Link href="/create" className={cn(buttonVariants({ variant: "outline" }), "mt-4 rounded-full")}>
                  Create your first post
                </Link>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
