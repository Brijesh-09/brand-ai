"use client";

import { ArrowUpRight, CalendarDays, Clapperboard, Lightbulb, Loader2, Lock, Newspaper, RefreshCw, Smartphone, Sparkles, Square, TrendingUp, Wand2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/components/app/me-provider";
import { SignupPrompt } from "@/components/app/signup-prompt";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/client/api";
import type { TrendCardView, TrendsResponse } from "@/lib/client/types";
import type { ContentFormat, ContentIdea } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const KIND: Record<TrendCardView["kind"], { label: string; icon: typeof TrendingUp; className: string; note: string }> = {
  live: { label: "Live trend", icon: TrendingUp, className: "bg-rose-50 text-rose-700", note: "Verified trending search, linked to its source" },
  news: { label: "Industry news", icon: Newspaper, className: "bg-sky-50 text-sky-700", note: "Recent headline, linked to the publisher" },
  seasonal: { label: "Seasonal", icon: CalendarDays, className: "bg-amber-50 text-amber-700", note: "Upcoming moment from our curated calendar" },
};

const FORMATS: { id: ContentFormat; label: string; icon: typeof Square }[] = [
  { id: "single", label: "Post", icon: Square },
  { id: "story", label: "Story", icon: Smartphone },
  { id: "reel", label: "Reel", icon: Clapperboard },
];

const today = () => new Date().toISOString().slice(0, 10);
const dayDiff = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000);
const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

function when(t: TrendCardView) {
  if (!t.date) return null;
  const d = dayDiff(t.date);
  if (t.kind === "seasonal") {
    const ongoing = d < 0 && t.endsOn && dayDiff(t.endsOn) >= 0;
    const label = ongoing ? `On now · until ${fmtDate(t.endsOn!)}` : d === 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days · ${fmtDate(t.date)}`;
    return t.approximate ? `${label} (approx.)` : label;
  }
  return d === 0 ? "Reported today" : d === -1 ? "Reported yesterday" : `Reported ${fmtDate(t.date)}`;
}

export function TrendsView() {
  const router = useRouter();
  const { me, refresh } = useMe();
  const [data, setData] = useState<TrendsResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "nobrand" | "error">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState<"limit" | "feature" | null>(null);
  const isGuest = me?.viewer.kind !== "user";

  useEffect(() => {
    api<TrendsResponse>("/api/trends")
      .then((r) => {
        setData(r);
        setState("ready");
      })
      .catch((err) => setState(err instanceof ApiError && err.status === 404 ? "nobrand" : "error"));
  }, []);

  async function reload(json: { region?: string; refresh?: boolean }) {
    setRefreshing(true);
    try {
      setData(await api<TrendsResponse>("/api/trends", { method: "POST", json }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }

  async function create(idea: ContentIdea, format: ContentFormat) {
    if (isGuest && format !== "single") return setLimitHit("feature");
    setBusy(`${idea.id}:${format}`);
    try {
      const r = await api<{ generationId: string }>("/api/generate", { method: "POST", json: { topic: idea.title, format, ideaId: idea.id } });
      void refresh();
      router.push(`/create/${r.generationId}`);
    } catch (err) {
      setBusy(null);
      if (err instanceof ApiError && (err.code === "guest_limit" || err.code === "auth_required")) {
        setLimitHit(err.code === "guest_limit" ? "limit" : "feature");
        void refresh();
      } else toast.error((err as Error).message);
    }
  }

  async function ideasFor(json: { patternId?: string; eventId?: string }, key: string) {
    setBusy(key);
    try {
      await api("/api/ideas", { method: "POST", json });
      router.push("/create");
    } catch (err) {
      setBusy(null);
      toast.error((err as Error).message);
    }
  }

  if (state === "nobrand") {
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
        <div className="grid size-14 place-items-center rounded-2xl bg-muted">
          <TrendingUp className="size-6 text-muted-foreground" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold">Let's learn your brand first</h1>
        <p className="mt-2 text-muted-foreground">We match trends and seasonal moments to your business, audience and goal.</p>
        <Link href="/" className={cn(buttonVariants(), "mt-6 h-11 rounded-full px-6")}>
          Scan my website
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-sm font-medium text-brand">Trending now</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Timely ideas, made for your brand</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">Seasonal moments, verified trends and industry news, matched to your business, audience and goal. Pick one and we'll design it.</p>
        </motion.div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="region">
            Region
          </label>
          <select
            id="region"
            value={data?.region ?? "GLOBAL"}
            disabled={!data || refreshing}
            onChange={(e) => reload({ region: e.target.value })}
            className="h-10 rounded-full border border-border bg-background px-4 text-sm font-medium outline-none transition hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {(data?.regions ?? [{ code: "GLOBAL", label: "Global" }]).map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => reload({ refresh: true })}
            disabled={!data || refreshing}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-medium transition hover:border-foreground/30 disabled:opacity-60"
          >
            <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} /> Refresh
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 text-xs text-muted-foreground">
        {(["live", "news", "seasonal"] as const).map((k) => {
          const K = KIND[k];
          return (
            <span key={k} className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-3 py-1.5">
              <K.icon className="size-3.5" />
              <span className="font-medium text-foreground">{K.label}</span> {K.note}
            </span>
          );
        })}
      </div>

      <AnimatePresence>{limitHit ? <SignupPrompt className="mt-8" onClose={() => setLimitHit(null)} reason={limitHit} /> : null}</AnimatePresence>

      {/* Picks */}
      <section className="mt-10">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-brand" /> Picked for you
        </h2>
        {data?.error ? <p className="mt-2 text-sm text-muted-foreground">{data.error}</p> : null}
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {state === "loading" || refreshing ? (
            [0, 1, 2].map((i) => (
              <div key={i} className="flex h-72 flex-col gap-3 rounded-3xl border border-border/60 bg-muted/30 p-5">
                <Skeleton className="h-5 w-28 rounded-full" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                {i === 0 ? <p className="mt-auto text-xs text-muted-foreground">Checking today's trends and matching them to your brand…</p> : null}
              </div>
            ))
          ) : state === "error" ? (
            <p className="text-sm text-muted-foreground">We couldn't load trends right now. Please try again.</p>
          ) : data && data.picks.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border p-6 text-sm text-muted-foreground md:col-span-2 lg:col-span-3">
              No strong matches right now{data.liveConsidered ? ` (we reviewed ${data.liveConsidered} live trends and headlines)` : ""}. Use an upcoming moment or a content pattern below.
            </div>
          ) : (
            data?.picks.map(({ trend, idea }, idx) => {
              const K = KIND[trend.kind];
              return (
                <motion.article
                  key={idea.id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col rounded-3xl border border-border/70 bg-background p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", K.className)}>
                      <K.icon className="size-3" /> {K.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{when(trend)}</span>
                  </div>
                  <div className="mt-3 text-xs text-muted-foreground">
                    {trend.sourceUrl ? (
                      <a href={trend.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium text-foreground/80 underline-offset-2 hover:underline">
                        {trend.title} <ArrowUpRight className="size-3" />
                      </a>
                    ) : (
                      <span className="font-medium text-foreground/80">{trend.title}</span>
                    )}
                    {trend.sourceName && trend.kind !== "seasonal" ? <span> · {trend.sourceName}</span> : null}
                  </div>
                  <h3 className="mt-3 text-[17px] font-semibold leading-snug">{idea.title}</h3>
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">“{idea.hook}”</p>
                  {idea.why ? <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground/90">{idea.why}</p> : null}
                  {idea.patternName ? <p className="mt-2 text-[11px] text-muted-foreground">Pattern: {idea.patternName}</p> : null}
                  <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
                    {FORMATS.map((f) => {
                      const locked = isGuest && f.id !== "single";
                      const best = idea.suggestedFormat === f.id || (idea.suggestedFormat === "carousel" && f.id === "single");
                      const key = `${idea.id}:${f.id}`;
                      return (
                        <button
                          key={f.id}
                          onClick={() => create(idea, f.id)}
                          disabled={!!busy}
                          className={cn(
                            "relative inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition disabled:opacity-60",
                            best ? "border-foreground bg-foreground text-background hover:opacity-90" : "border-border hover:border-foreground/30",
                          )}
                        >
                          {busy === key ? <Loader2 className="size-3.5 animate-spin" /> : locked ? <Lock className="size-3.5" /> : <f.icon className="size-3.5" />}
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </motion.article>
              );
            })
          )}
        </div>
      </section>

      {/* Calendar */}
      <section className="mt-12">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <CalendarDays className="size-4 text-brand" /> Coming up for your business
        </h2>
        <div className="mt-4 divide-y divide-border/70 overflow-hidden rounded-3xl border border-border/70 bg-background">
          {!data
            ? [0, 1, 2].map((i) => (
                <div key={i} className="p-4">
                  <Skeleton className="h-10 w-full" />
                </div>
              ))
            : data.upcoming.length === 0
              ? <p className="p-5 text-sm text-muted-foreground">No relevant moments in the next few months for this region.</p>
              : data.upcoming.map((e) => {
                  const d = e.daysUntil;
                  const key = `event:${e.id}`;
                  return (
                    <div key={e.id} className="flex items-center gap-4 p-4">
                      <div className="grid w-14 shrink-0 place-items-center rounded-2xl bg-muted py-2 text-center">
                        {d < 0 ? (
                          <span className="py-1.5 text-xs font-semibold uppercase tracking-wide text-brand">Now</span>
                        ) : (
                          <>
                            <span className="text-[11px] font-medium uppercase text-muted-foreground">{e.date ? new Date(`${e.date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", timeZone: "UTC" }) : ""}</span>
                            <span className="text-lg font-semibold leading-none">{e.date ? Number(e.date.slice(8, 10)) : ""}</span>
                          </>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                          {e.title}
                          <span className="text-xs font-normal text-muted-foreground">
                            {d < 0 ? (e.endsOn ? `On now · until ${fmtDate(e.endsOn)}` : "On now") : d === 0 ? "Today" : `in ${d} days`}
                            {e.approximate ? " · date approximate" : ""}
                          </span>
                        </div>
                        <p className="truncate text-sm text-muted-foreground">{e.summary}</p>
                      </div>
                      <button
                        onClick={() => ideasFor({ eventId: e.id }, key)}
                        disabled={!!busy}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium transition hover:border-foreground/30 disabled:opacity-60"
                      >
                        {busy === key ? <Loader2 className="size-3.5 animate-spin" /> : <Lightbulb className="size-3.5" />}
                        <span className="hidden sm:inline">Get ideas</span>
                      </button>
                    </div>
                  );
                })}
        </div>
      </section>

      {/* Patterns */}
      <section className="mt-12">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Wand2 className="size-4 text-brand" /> Content patterns that fit your goal
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Proven formats chosen for your industry and goal. These are curated patterns, not live trends.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.patterns ?? []).map((p) => {
            const key = `pattern:${p.id}`;
            return (
              <div key={p.id} className="flex flex-col rounded-3xl border border-border/70 bg-background p-5">
                <span className="w-fit rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold capitalize">{p.category.replace("-", " ")}</span>
                <h3 className="mt-3 font-semibold">{p.name}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{p.summary}</p>
                <p className="mt-2 text-xs text-muted-foreground">e.g. “{p.hook.replace(/[{}]/g, "")}”</p>
                <div className="mt-auto pt-4">
                  <button
                    onClick={() => ideasFor({ patternId: p.id }, key)}
                    disabled={!!busy}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium transition hover:border-foreground/30 disabled:opacity-60"
                  >
                    {busy === key ? <Loader2 className="size-3.5 animate-spin" /> : <Lightbulb className="size-3.5" />} Ideas with this pattern
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <p className="mt-10 text-xs text-muted-foreground">
        Live trends and news come from public sources and link to the original. We never invent trend statistics, offers or results; posts only use facts from your brand profile.
      </p>
    </div>
  );
}
