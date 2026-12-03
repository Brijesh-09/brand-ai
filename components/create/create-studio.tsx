"use client";

import { CalendarDays, Check, Clapperboard, GalleryHorizontalEnd, Loader2, Lock, PencilLine, RefreshCw, Smartphone, Sparkles, Square, TrendingUp, Wand2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/components/app/me-provider";
import { SignupPrompt } from "@/components/app/signup-prompt";
import { UploadPicker, type PickedUpload } from "@/components/create/upload-picker";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/client/api";
import type { BrandView } from "@/lib/client/types";
import type { ContentFormat, ContentIdea } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const PILLAR_COLORS: Record<string, string> = {
  Educate: "bg-sky-50 text-sky-700",
  "Product spotlight": "bg-violet-50 text-violet-700",
  "Social proof": "bg-emerald-50 text-emerald-700",
  "Behind the scenes": "bg-amber-50 text-amber-700",
  Community: "bg-pink-50 text-pink-700",
  Offer: "bg-orange-50 text-orange-700",
  Inspiration: "bg-indigo-50 text-indigo-700",
  Educational: "bg-sky-50 text-sky-700",
  Storytelling: "bg-rose-50 text-rose-700",
  Comparison: "bg-teal-50 text-teal-700",
  Curiosity: "bg-fuchsia-50 text-fuchsia-700",
  "Problem → solution": "bg-lime-50 text-lime-800",
  Proof: "bg-emerald-50 text-emerald-700",
  Engagement: "bg-pink-50 text-pink-700",
  Seasonal: "bg-orange-50 text-orange-700",
};

function trendLabel(t: NonNullable<ContentIdea["trend"]>) {
  if (t.kind !== "seasonal") return t.kind === "live" ? "Trending now" : "In the news";
  if (!t.date) return t.title;
  const days = Math.round((Date.parse(`${t.date}T00:00:00Z`) - Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)) / 86_400_000);
  return days > 1 ? `${t.title} · in ${days} days` : days === 1 ? `${t.title} · tomorrow` : days === 0 ? `${t.title} · today` : t.title;
}

export function BrandChip({ brand }: { brand: BrandView }) {
  const p = brand.profile!;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-background py-2 pl-2 pr-4 shadow-sm">
      <div className="grid size-10 place-items-center overflow-hidden rounded-xl border border-border/60 bg-white p-1">
        {brand.logoSignedUrl && p.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoSignedUrl} alt="" className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-sm font-bold" style={{ color: p.colors.primary }}>
            {p.businessName.slice(0, 1)}
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{p.businessName}</div>
        <div className="mt-0.5 flex gap-1">
          {[p.colors.primary, p.colors.secondary, p.colors.accent, p.colors.background].map((c, i) => (
            <span key={i} className="size-3 rounded-full border border-black/10" style={{ background: c }} />
          ))}
        </div>
      </div>
      <Link href="/brand" className="ml-2 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        Edit
      </Link>
    </div>
  );
}

export function CreateStudio() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, refresh } = useMe();
  const [brand, setBrand] = useState<BrandView | null | undefined>(undefined);
  const [ideas, setIdeas] = useState<ContentIdea[]>([]);
  const [selected, setSelected] = useState<string | null>(params.get("idea"));
  const [custom, setCustom] = useState(params.get("topic") ?? "");
  const initialFormat = params.get("format");
  const validFormat = (f: string | null) => (FORMAT_OPTIONS.some((o) => o.id === f) ? (f as ContentFormat) : null);
  const [formatChoice, setFormat] = useState<ContentFormat>(validFormat(initialFormat) ?? "single");
  // Sidebar shortcuts (/create?format=reel) change the query without remounting this page.
  const [seenFormatParam, setSeenFormatParam] = useState(initialFormat);
  if (seenFormatParam !== initialFormat) {
    setSeenFormatParam(initialFormat);
    if (validFormat(initialFormat)) setFormat(validFormat(initialFormat)!);
  }
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const [uploads, setUploads] = useState<PickedUpload[]>([]);

  const isGuest = me?.viewer.kind !== "user";
  const guestLeft = me?.usage?.kind === "guest" ? Math.max(0, me.usage.posts.limit - me.usage.posts.used) : null;
  const outOfPosts = (isGuest && guestLeft === 0) || limitHit;

  useEffect(() => {
    api<{ brand: BrandView | null }>("/api/brand")
      .then((r) => {
        setBrand(r.brand);
        setIdeas(r.brand?.ideas ?? []);
        const pre = r.brand?.ideas.find((i) => i.id === params.get("idea"));
        if (pre && me?.viewer.kind === "user" && !initialFormat) setFormat(pre.suggestedFormat);
      })
      .catch(() => setBrand(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const format = isGuest ? "single" : formatChoice;

  const idea = ideas.find((i) => i.id === selected) ?? null;
  const topic = custom.trim() || idea?.title || "";

  function pickIdea(i: ContentIdea) {
    setSelected(i.id === selected ? null : i.id);
    setCustom("");
    if (!isGuest) setFormat(i.suggestedFormat);
  }

  async function refreshIdeas() {
    setRefreshing(true);
    try {
      const r = await api<{ ideas: ContentIdea[] }>("/api/ideas", { method: "POST" });
      setIdeas(r.ideas);
      setSelected(null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }

  async function generate() {
    if (topic.length < 3) return toast.error("Pick an idea or describe your own topic.");
    setBusy(true);
    try {
      const r = await api<{ generationId: string }>("/api/generate", { method: "POST", json: { topic, format, ideaId: custom.trim() ? null : selected, uploads: uploads.map((u) => ({ id: u.id, role: u.role })) } });
      void refresh();
      router.push(`/create/${r.generationId}`);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && (err.code === "guest_limit" || err.code === "auth_required")) {
        setLimitHit(true);
        void refresh();
      } else toast.error((err as Error).message);
    }
  }

  if (brand === undefined) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6">
        <Skeleton className="h-9 w-80" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-40 rounded-3xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!brand || brand.status !== "ready" || !brand.profile) {
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
        <div className="grid size-14 place-items-center rounded-2xl bg-muted">
          <Wand2 className="size-6 text-muted-foreground" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold">Let's learn your brand first</h1>
        <p className="mt-2 text-muted-foreground">Scan your website so every post looks and sounds like you.</p>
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
          <p className="text-sm font-medium text-brand">Step 3 of 3 · Create</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">What should we post about?</h1>
          <p className="mt-2 text-muted-foreground">Pick one of your personalised ideas or write your own topic.</p>
        </motion.div>
        <BrandChip brand={brand} />
      </div>

      <div className="mt-9 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-brand" /> Ideas for {brand.profile.businessName}
        </h2>
        <div className="flex items-center gap-1">
          <Link href="/trends" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground">
            <TrendingUp className="size-3.5" /> Trending now
          </Link>
          <button onClick={refreshIdeas} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-60">
            <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} /> New ideas
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {refreshing || ideas.length === 0
          ? [0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-44 rounded-3xl border border-border/60 bg-muted/40 p-5">
                {ideas.length === 0 && !refreshing && i === 0 ? (
                  <div className="flex h-full flex-col items-start justify-center gap-3">
                    <p className="text-sm text-muted-foreground">No ideas yet.</p>
                    <button onClick={refreshIdeas} className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
                      Generate ideas
                    </button>
                  </div>
                ) : (
                  <div className="shimmer h-full rounded-2xl" />
                )}
              </div>
            ))
          : ideas.map((i, idx) => {
              const on = selected === i.id && !custom.trim();
              return (
                <motion.button
                  key={i.id}
                  type="button"
                  onClick={() => pickIdea(i)}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  className={cn(
                    "group relative flex h-full flex-col items-start rounded-3xl border bg-background p-5 text-left shadow-sm transition-[border-color,box-shadow] duration-300",
                    on ? "border-brand shadow-[0_0_0_3px_color-mix(in_oklch,var(--brand)_18%,transparent),0_18px_40px_-18px_rgba(80,40,200,0.4)]" : "border-border/70 hover:border-foreground/20 hover:shadow-lg",
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", PILLAR_COLORS[i.pillar] ?? "bg-muted text-foreground")}>{i.patternName ?? i.pillar}</span>
                    <span className={cn("grid size-6 place-items-center rounded-full border transition-all", on ? "border-brand bg-brand text-white" : "border-border text-transparent group-hover:border-foreground/30")}>
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                  </div>
                  <h3 className="mt-4 text-[17px] font-semibold leading-snug">{i.title}</h3>
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">“{i.hook}”</p>
                  {i.why ? <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground/90">{i.why}</p> : null}
                  {i.trend ? (
                    <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">
                      <CalendarDays className="size-3" /> {trendLabel(i.trend)}
                    </span>
                  ) : null}
                  <div className="mt-auto flex items-center gap-1.5 pt-4 text-xs text-muted-foreground">
                    {(() => {
                      const f = FORMAT_OPTIONS.find((o) => o.id === i.suggestedFormat) ?? FORMAT_OPTIONS[0];
                      return (
                        <>
                          <f.icon className="size-3.5" /> Best as a {f.noun}
                        </>
                      );
                    })()}
                  </div>
                </motion.button>
              );
            })}

        {/* Custom topic card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className={cn(
            "flex flex-col rounded-3xl border border-dashed bg-background p-5 transition-all duration-300",
            custom.trim() ? "border-brand shadow-[0_0_0_3px_color-mix(in_oklch,var(--brand)_18%,transparent)]" : "border-border",
          )}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <PencilLine className="size-4 text-muted-foreground" /> Your own topic
          </div>
          <textarea
            value={custom}
            onChange={(e) => setCustom(e.target.value.slice(0, 300))}
            rows={3}
            placeholder={`e.g. What makes ${brand.profile.businessName} different`}
            className="mt-3 flex-1 resize-none bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/60"
          />
        </motion.div>
      </div>

      <div className="mt-6">
        <UploadPicker value={uploads} onChange={setUploads} />
      </div>

      {/* Format + generate */}
      <div className="mt-8 grid gap-4 rounded-3xl border border-border/70 bg-muted/30 p-4 sm:p-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {FORMAT_OPTIONS.map((f) => {
            const locked = isGuest && f.id !== "single";
            return (
              <FormatOption
                key={f.id}
                active={format === f.id}
                locked={locked}
                onClick={() => (locked ? setLimitHit(true) : setFormat(f.id))}
                icon={<f.icon className="size-5" />}
                title={f.label}
                sub={locked ? "Free account" : f.sub}
              />
            );
          })}
        </div>
        <div className="flex flex-col items-stretch gap-2 lg:items-end">
          <button
            onClick={generate}
            disabled={busy || outOfPosts || !topic}
            className="group relative inline-flex h-14 items-center justify-center gap-2 overflow-hidden rounded-2xl bg-foreground px-8 text-[15px] font-semibold text-background shadow-lg transition-all hover:shadow-xl active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="absolute inset-0 bg-gradient-brand opacity-0 transition-opacity duration-500 group-hover:opacity-100 group-disabled:opacity-0" />
            <span className="relative inline-flex items-center gap-2">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
              {busy ? "Starting…" : isGuest ? "Create my free post" : format === "reel" ? "Create 3 reels" : format === "story" ? "Create 3 stories" : "Create 3 concepts"}
            </span>
          </button>
          <span className="text-center text-xs text-muted-foreground lg:text-right">
            {isGuest
              ? guestLeft !== null
                ? `${guestLeft} of ${me?.usage?.posts.limit} free posts left`
                : "Free posts, no signup needed"
              : me?.usage
                ? `${Math.max(0, me.usage.posts.limit - me.usage.posts.used)} generations left this month`
                : ""}
          </span>
        </div>
      </div>

      <AnimatePresence>{outOfPosts ? <SignupPrompt className="mt-8" onClose={() => setLimitHit(false)} reason={guestLeft === 0 ? "limit" : "feature"} /> : null}</AnimatePresence>
    </div>
  );
}

const FORMAT_OPTIONS: { id: ContentFormat; label: string; noun: string; sub: string; icon: typeof Square }[] = [
  { id: "single", label: "Post", noun: "single post", sub: "4:5 image", icon: Square },
  { id: "carousel", label: "Carousel", noun: "carousel", sub: "5 slides · 4:5", icon: GalleryHorizontalEnd },
  { id: "story", label: "Story", noun: "story", sub: "9:16 image", icon: Smartphone },
  { id: "reel", label: "Reel", noun: "reel", sub: "9:16 video · ~10s", icon: Clapperboard },
];

function FormatOption({ active, locked, onClick, icon, title, sub }: { active: boolean; locked?: boolean; onClick: () => void; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center gap-3.5 rounded-2xl border bg-background p-3.5 text-left transition-all duration-200",
        active ? "border-foreground shadow-md" : "border-border hover:border-foreground/30",
      )}
    >
      <span className={cn("grid size-11 place-items-center rounded-xl transition-colors", active ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 font-semibold">
          {title} {locked ? <Lock className="size-3.5 text-muted-foreground" /> : null}
        </span>
        <span className="block text-xs text-muted-foreground">{sub}</span>
      </span>
    </button>
  );
}
