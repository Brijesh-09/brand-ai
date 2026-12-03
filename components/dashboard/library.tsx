"use client";

import { Images } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireUser } from "@/hooks/use-require-user";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { GenerationCard } from "./generation-card";
import type { LibraryItem } from "./types";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "single", label: "Single posts" },
  { key: "carousel", label: "Carousels" },
  { key: "story", label: "Stories" },
  { key: "reel", label: "Reels" },
] as const;

export function Library() {
  const { ready } = useRequireUser();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");

  useEffect(() => {
    if (!ready) return;
    api<{ generations: LibraryItem[] }>("/api/generations?limit=60").then((r) => setItems(r.generations)).catch(() => setItems([]));
  }, [ready]);

  const shown = (items ?? []).filter((g) => filter === "all" || g.format === filter);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Content library</h1>
          <p className="mt-1.5 text-muted-foreground">Every post, carousel, story and reel you've created. Open one to preview, copy or download.</p>
        </div>
        <div className="relative flex rounded-full bg-muted p-1">
          {FILTERS.map((f) => (
            <button key={f.key} onClick={() => setFilter(f.key)} className={cn("relative z-10 h-8 rounded-full px-3.5 text-sm transition-colors", filter === f.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {filter === f.key ? <motion.span layoutId="lib-filter" className="absolute inset-0 -z-10 rounded-full bg-background shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 38 }} /> : null}
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8">
        {!ready || items === null ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-72 rounded-3xl" />
            ))}
          </div>
        ) : shown.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((g, i) => (
              <GenerationCard key={g.id} g={g} index={i} />
            ))}
          </div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="grid place-items-center rounded-3xl border border-dashed border-border py-20 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-muted">
              <Images className="size-6 text-muted-foreground" />
            </span>
            <h2 className="mt-4 text-lg font-semibold">{items.length ? "Nothing here yet" : "Your library is empty"}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{items.length ? "Try a different filter." : "Create your first post and it will be saved here."}</p>
            <Link href="/create" className={cn(buttonVariants(), "mt-6 h-10 rounded-full px-5")}>
              Create content
            </Link>
          </motion.div>
        )}
      </div>
    </div>
  );
}
