"use client";

import { ArrowLeft, CheckCircle2, Download, FileArchive, ImageIcon, Loader2, Plus, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/components/app/me-provider";
import { SignupPrompt } from "@/components/app/signup-prompt";
import { StepList, stepProgress } from "@/components/scan/step-list";
import { buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePoll } from "@/hooks/use-poll";
import { api, ApiError } from "@/lib/client/api";
import type { JobView } from "@/lib/client/types";
import type { ConceptView, ContentFormat, GenerationView as Gen } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";
import { SlideViewer } from "./slide-viewer";
import { VisualEditor } from "./visual-editor";

type Data = Gen & { job: JobView | null };

const LAYOUT_LABEL: Record<string, string> = {
  immersive: "Immersive photo",
  split: "Split panel",
  editorial: "Editorial",
  bold: "Bold type",
  card: "Floating card",
};

const STATUS_TEXT: Record<string, string> = {
  queued: "Waiting to start",
  directing: "Shaping the creative direction",
  imaging: "Generating imagery",
  rendering: "Typesetting and validating",
};

function imagerySummary(a: NonNullable<ConceptView["validation"]>["assets"]) {
  if (!a) return "Imagery";
  const ai = a.generated + a.reused;
  const parts = [
    a.upload ? `${a.upload} your image${a.upload > 1 ? "s" : ""}` : "",
    a.brand ? `${a.brand} website photo${a.brand > 1 ? "s" : ""}` : "",
    a.video ? `${a.video} video clip${a.video > 1 ? "s" : ""}` : "",
    a.stock ? `${a.stock} stock` : "",
    ai ? `${ai} AI image${ai > 1 ? "s" : ""}` : "",
    a.abstract ? `${a.abstract} designed backdrop${a.abstract > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Typography only";
}

const terminal = (s: string) => s === "succeeded" || s === "failed";

const FORMAT_BADGE: Record<ContentFormat, string> = { single: "Single post", carousel: "Carousel · 5 slides", story: "Story · 9:16", reel: "Reel · video" };
const FORMAT_NOTE: Record<ContentFormat, string> = {
  single: "Each concept gets its own direction, imagery and layout.",
  carousel: "Carousels take a little longer: 15 slides across 3 concepts.",
  story: "Each story gets its own direction, imagery and layout.",
  reel: "Reels take longest: we generate a shot per scene, then animate and encode each video.",
};
const isVertical = (f?: ContentFormat) => f === "story" || f === "reel";

export function GenerationView() {
  const { id } = useParams<{ id: string }>();
  const { me, refresh } = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [missing, setMissing] = useState(false);
  const [active, setActive] = useState(0);
  const [slideState, setSlideState] = useState<{ key: string; index: number }>({ key: "", index: 0 });
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [started] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const running = !missing && (!data || data.status === "queued" || data.status === "running" || data.concepts.some((c) => !terminal(c.status)) || data.job?.status === "running");

  usePoll(
    async () => {
      try {
        const d = await api<Data>(`/api/generations/${id}`);
        setData(d);
        if (!d.concepts.some((c) => !terminal(c.status))) {
          setRegenerating(null);
          void refresh();
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) setMissing(true);
      }
    },
    2000,
    running,
  );

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running, started]);

  const concepts = data?.concepts ?? [];
  const concept = concepts[active];
  const slideKey = concept ? `${concept.id}-${concept.version}` : "";
  const slide = slideState.key === slideKey ? slideState.index : 0;
  const setSlide = (index: number) => setSlideState({ key: slideKey, index });

  const isUser = me?.viewer.kind === "user";
  const guestDone = me?.usage?.kind === "guest" && me.usage.posts.used >= me.usage.posts.limit;
  const anyDone = concepts.some((c) => c.status === "succeeded");

  async function regenerate(c: ConceptView) {
    setRegenerating(c.id);
    try {
      await api(`/api/concepts/${c.id}/regenerate`, { method: "POST" });
      setData((d) => (d ? { ...d, concepts: d.concepts.map((x) => (x.id === c.id ? { ...x, status: "directing", error: null } : x)) } : d));
      toast("Exploring a new direction for this concept");
    } catch (err) {
      setRegenerating(null);
      toast.error((err as Error).message);
    }
  }

  if (missing) {
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
        <h1 className="text-2xl font-semibold">We couldn't find this content</h1>
        <p className="mt-2 text-muted-foreground">It may belong to another account or browser.</p>
        <Link href="/create" className={cn(buttonVariants(), "mt-6 h-11 rounded-full px-6")}>
          Create something new
        </Link>
      </div>
    );
  }

  const job = data?.job;
  const frameCls = isVertical(data?.format) ? "aspect-[9/16] max-w-[360px]" : "aspect-[4/5] max-w-[520px]";
  const showProgress = !!data && (data.status === "queued" || data.status === "running") && !anyDone;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={isUser ? "/library" : "/create"} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="size-4" /> {isUser ? "Library" : "Back"}
        </Link>
        <Link href="/create" className={cn(buttonVariants({ variant: "outline" }), "h-9 rounded-full px-4")}>
          <Plus className="size-4" /> New content
        </Link>
      </div>

      <div className="mt-5">
        {data ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <span className="rounded-full bg-muted px-2.5 py-1">{FORMAT_BADGE[data.format]}</span>
              <span>{data.brandName}</span>
            </div>
            <h1 className="mt-3 max-w-3xl text-balance text-2xl font-semibold tracking-tight sm:text-3xl">{data.topic}</h1>
            {data.strategy ? (
              <div className="mt-3 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                {data.strategy.goal ? <span className="rounded-full border border-border px-2.5 py-1 font-medium text-foreground">{data.strategy.goal}</span> : null}
                {data.strategy.pattern ? <span>Pattern: {data.strategy.pattern}</span> : null}
                {data.strategy.trend ? (
                  <span>
                    {data.strategy.trend.kind === "seasonal" ? "Moment" : "Trend"}:{" "}
                    {data.strategy.trend.sourceUrl ? (
                      <a href={data.strategy.trend.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                        {data.strategy.trend.title}
                      </a>
                    ) : (
                      data.strategy.trend.title
                    )}
                  </span>
                ) : null}
                {data.strategy.objective ? <span className="basis-full">Objective: {data.strategy.objective}</span> : null}
              </div>
            ) : null}
          </motion.div>
        ) : (
          <div className="space-y-3">
            <div className="shimmer h-6 w-40 rounded-full bg-muted" />
            <div className="shimmer h-9 w-2/3 rounded-xl bg-muted" />
          </div>
        )}
      </div>

      {/* Overall progress */}
      <AnimatePresence>
        {showProgress && job ? (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-6 grid gap-6 rounded-3xl border border-border/70 bg-background p-5 shadow-sm sm:p-6 md:grid-cols-[1fr_1.2fr] md:items-center">
              <div>
                <p className="text-sm font-medium text-brand">Designing your content</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {FORMAT_NOTE[data?.format ?? "single"]} Usually 1–3 minutes.
                </p>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
                  <motion.div className="h-full rounded-full bg-gradient-brand" animate={{ width: `${stepProgress(job.steps, job.status)}%` }} transition={{ duration: 0.8 }} />
                </div>
                <div className="mt-2 text-xs text-muted-foreground">{elapsed}s elapsed</div>
              </div>
              <StepList steps={job.steps} />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {data?.status === "failed" && !anyDone ? (
        <div className="mt-8 rounded-3xl border border-destructive/20 bg-destructive/5 p-6">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 size-5 text-destructive" />
            <div>
              <h2 className="font-semibold">We couldn't create this content</h2>
              <p className="mt-1 text-sm text-muted-foreground">{data.error ?? "Something went wrong."} Your usage for this request was not counted.</p>
              <Link href={`/create?topic=${encodeURIComponent(data.topic)}`} className={cn(buttonVariants(), "mt-4 h-10 rounded-full px-5")}>
                Try again
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {/* Concept tabs */}
      {concepts.length > 1 ? (
        <div className="mt-8 flex gap-2 overflow-x-auto pb-1" role="tablist">
          {concepts.map((c, i) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={cn(
                "relative flex min-w-[200px] flex-1 items-center gap-3 rounded-2xl border p-2.5 pr-4 text-left transition-all duration-300",
                i === active ? "border-foreground bg-background shadow-md" : "border-border/70 bg-background/60 hover:border-foreground/25",
              )}
            >
              <span className={cn("relative w-11 shrink-0 overflow-hidden rounded-lg bg-muted", isVertical(data?.format) ? "aspect-[9/16]" : "aspect-[4/5]")}>
                {(c.slides[0]?.posterUrl ?? c.slides[0]?.url) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.slides[0].kind === "video" ? c.slides[0].posterUrl : c.slides[0].url} alt="" className="size-full object-cover" />
                ) : !terminal(c.status) ? (
                  <span className="shimmer absolute inset-0" />
                ) : null}
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">Concept {i + 1}</span>
                <span className="block truncate text-sm font-semibold">{c.name ?? (c.status === "failed" ? "Unavailable" : "Designing…")}</span>
              </span>
              {!terminal(c.status) ? <Loader2 className="ml-auto size-4 shrink-0 animate-spin text-muted-foreground" /> : null}
            </button>
          ))}
        </div>
      ) : null}

      {/* Active concept */}
      {concept ? (
        <AnimatePresence mode="wait">
          <motion.div
            key={`${concept.id}-${concept.version}-${concept.slides.length > 0}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]"
          >
            <div>
              {concept.slides.length && concept.status !== "failed" ? (
                <div className="relative">
                  <SlideViewer slides={concept.slides} alt={concept.name ?? "Generated post"} index={Math.min(slide, concept.slides.length - 1)} onIndex={setSlide} vertical={isVertical(data?.format)} />
                  {!terminal(concept.status) ? (
                    <div className={cn("absolute inset-x-0 top-0 mx-auto grid w-full place-items-center rounded-[1.75rem] bg-background/55 backdrop-blur-sm", frameCls)}>
                      <div className="glass flex items-center gap-2.5 rounded-full px-4 py-2 text-sm font-medium shadow-lg">
                        <Loader2 className="size-4 animate-spin text-brand" />
                        {STATUS_TEXT[concept.status] ?? "Working"}…
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : concept.status === "failed" ? (
                <div className={cn("mx-auto grid w-full place-items-center rounded-[1.75rem] border border-dashed border-border bg-muted/30 p-8 text-center", frameCls)}>
                  <div>
                    <TriangleAlert className="mx-auto size-6 text-muted-foreground" />
                    <p className="mt-3 font-medium">This concept couldn't be created</p>
                    <p className="mt-1 text-sm text-muted-foreground">{concept.error}</p>
                    {isUser ? (
                      <button onClick={() => regenerate(concept)} className={cn(buttonVariants(), "mt-5 h-10 rounded-full px-5")}>
                        <RefreshCw className="size-4" /> Try a new direction
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className={cn("relative mx-auto w-full overflow-hidden rounded-[1.75rem] bg-muted ring-1 ring-black/5", frameCls)}>
                  <div className="shimmer absolute inset-0" />
                  <div className="absolute inset-x-8 bottom-10 space-y-3">
                    <div className="h-5 w-24 rounded-full bg-foreground/10" />
                    <div className="h-8 w-[85%] rounded-lg bg-foreground/10" />
                    <div className="h-8 w-[60%] rounded-lg bg-foreground/10" />
                  </div>
                  <div className="glass absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-full px-4 py-2 text-sm font-medium shadow-lg">
                    <Loader2 className="size-4 animate-spin text-brand" />
                    {STATUS_TEXT[concept.status] ?? "Working"}…
                  </div>
                </div>
              )}
            </div>

            <ConceptDetails
              concept={concept}
              format={data!.format}
              slideIndex={slide}
              isUser={isUser}
              regenerating={regenerating === concept.id || (!terminal(concept.status) && concept.slides.length > 0)}
              onRegenerate={() => regenerate(concept)}
              onVisualStarted={() => {
                setRegenerating(concept.id);
                setData((d) => (d ? { ...d, concepts: d.concepts.map((x) => (x.id === concept.id ? { ...x, status: "imaging", error: null } : x)) } : d));
              }}
            />
          </motion.div>
        </AnimatePresence>
      ) : !data ? (
        <div className="mt-8 grid gap-10 lg:grid-cols-2">
          <div className={cn("shimmer mx-auto w-full rounded-[1.75rem] bg-muted", frameCls)} />
          <div className="space-y-4">
            <div className="shimmer h-8 w-1/2 rounded-xl bg-muted" />
            <div className="shimmer h-40 rounded-2xl bg-muted" />
          </div>
        </div>
      ) : null}

      <AnimatePresence>{!isUser && guestDone && anyDone && !running ? <SignupPrompt reason="limit" className="mt-14" /> : null}</AnimatePresence>
    </div>
  );
}

function Check({ ok, label, tip }: { ok: boolean; label: string; tip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span />} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
        {ok ? <CheckCircle2 className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
        {label}
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

function ConceptDetails({
  concept,
  format,
  slideIndex,
  isUser,
  regenerating,
  onRegenerate,
  onVisualStarted,
}: {
  concept: ConceptView;
  format: ContentFormat;
  slideIndex: number;
  isUser: boolean;
  regenerating: boolean;
  onRegenerate: () => void;
  onVisualStarted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const v = concept.validation;
  const ready = concept.status === "succeeded" || (concept.slides.length > 0 && concept.status !== "failed");
  const hashtags = useMemo(() => concept.hashtags.join(" "), [concept.hashtags]);
  const base = `/api/concepts/${concept.id}/download`;

  return (
    <div className="min-w-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {concept.design || concept.layout ? <span className="text-xs font-semibold uppercase tracking-[0.08em] text-brand">{concept.design ?? LAYOUT_LABEL[concept.layout!] ?? concept.layout}</span> : null}
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">{concept.name ?? <span className="text-muted-foreground">Designing concept…</span>}</h2>
        </div>
        {isUser && (ready || concept.status === "failed") ? (
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            {concept.status === "succeeded" && concept.slides.length && concept.editable ? (
              <button onClick={() => setEditing(true)} disabled={regenerating} className={cn(buttonVariants({ variant: "outline" }), "h-9 rounded-full px-3.5")}>
                <ImageIcon className="size-4" /> Change visual
              </button>
            ) : null}
            <button onClick={onRegenerate} disabled={regenerating} className={cn(buttonVariants({ variant: "outline" }), "h-9 rounded-full px-3.5")}>
              <RefreshCw className={cn("size-4", regenerating && "animate-spin")} /> Regenerate
            </button>
          </div>
        ) : null}
        {editing ? (
          <VisualEditor
            open={editing}
            onOpenChange={setEditing}
            conceptId={concept.id}
            format={format}
            slideCount={format === "reel" ? (concept.sceneCount ?? 1) : concept.slides.length}
            currentSlide={slideIndex}
            onStarted={onVisualStarted}
          />
        ) : null}
      </div>
      {concept.direction ? <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{concept.direction}</p> : <div className="shimmer mt-4 h-14 rounded-xl bg-muted" />}

      {concept.error && ready ? <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{concept.error}</p> : null}

      {ready ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <a href={`${base}?slide=${slideIndex + 1}`} className={cn(buttonVariants(), "h-10 rounded-full px-4")} download>
            <Download className="size-4" /> {format === "carousel" ? `Download slide ${slideIndex + 1}` : format === "reel" ? "Download MP4" : "Download PNG"}
          </a>
          {format === "reel" ? (
            <a href={`${base}?cover=1`} className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-full px-4")} download>
              <Download className="size-4" /> Cover image
            </a>
          ) : null}
          {format === "carousel" ? (
            <a href={`${base}?format=zip`} className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-full px-4")} download>
              <FileArchive className="size-4" /> All 5 slides (ZIP)
            </a>
          ) : null}
        </div>
      ) : null}

      {v ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <ShieldCheck className="size-4 text-muted-foreground" />
          <Check ok={v.textFit} label="Text fits" tip={v.textFit ? "All text fits its layout without clipping." : v.warnings.find((w) => w.includes("shortened")) ?? "Some text was shortened to fit."} />
          <Check ok={v.contrast.pass} label={`Contrast ${v.contrast.min}:1`} tip="Lowest text contrast measured on the final design (WCAG AA is 4.5:1)." />
          <Check ok label={v.proofread.changed ? "Proofread · fixed" : "Proofread"} tip={v.proofread.notes.length ? v.proofread.notes.join(" · ") : "Spelling and grammar checked."} />
          <Check ok={v.dimensions} label={`${concept.slides[0]?.width ?? 1080} × ${concept.slides[0]?.height ?? 1350}`} tip={(concept.slides[0]?.height ?? 1350) > 1350 ? "Exact Instagram 9:16 story/reel dimensions." : "Exact Instagram portrait dimensions."} />
          <Check ok={!v.imageFallback} label={v.brand.logo ? "Brand colors + logo" : "Brand colors"} tip={v.imageFallback ? "Image generation was unavailable for a slide; a brand graphic was used instead." : "Uses your brand palette and typography."} />
          {v.layout ? (
            <Check
              ok={v.layout.pass}
              label={v.layout.corrected.length ? "Layout · fixed" : "Layout"}
              tip={[...(v.layout.issues.length ? v.layout.issues : ["Alignment, spacing, overlaps and logo placement checked."]), ...v.layout.corrected].join(" · ")}
            />
          ) : null}
          {v.safeZones !== undefined && (concept.slides[0]?.height ?? 1350) > 1350 ? <Check ok={v.safeZones} label="Safe zones" tip="Text and logo stay clear of Instagram's top and bottom UI." /> : null}
          {v.claims?.checked ? (
            <Check ok label={v.claims.fixed.length ? "Claims · fixed" : "Claims checked"} tip={v.claims.fixed.length ? `Softened unsupported claims: ${v.claims.fixed.join(" · ")}` : "Business claims checked against your brand facts."} />
          ) : null}
          {v.assets ? (
            <Check
              ok
              label={imagerySummary(v.assets)}
              tip={`Visuals: ${v.assets.upload ?? 0} yours, ${v.assets.brand} from your website, ${v.assets.stock} stock photos, ${v.assets.video ?? 0} stock clips, ${v.assets.generated} AI-generated, ${v.assets.reused} reused, ${v.assets.abstract ?? 0} designed backdrops, ${v.assets.none} typography-only slides${v.assets.regenerated ? `, ${v.assets.regenerated} regenerated after an image check` : ""}${v.assets.missing ? `, ${v.assets.missing} unavailable` : ""}.`}
            />
          ) : null}
          {v.repetition && !v.repetition.pass ? <Check ok={false} label="Similar to recent" tip={v.repetition.note ?? ""} /> : null}
        </div>
      ) : null}

      <div className="mt-7 rounded-3xl border border-border/70 bg-background p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Caption</h3>
          {concept.caption ? <CopyButton text={concept.caption} label="Caption" /> : null}
        </div>
        {concept.caption ? (
          <p className="mt-3 max-h-72 overflow-y-auto whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">{concept.caption}</p>
        ) : (
          <div className="mt-3 space-y-2">
            <div className="shimmer h-4 rounded bg-muted" />
            <div className="shimmer h-4 w-5/6 rounded bg-muted" />
            <div className="shimmer h-4 w-2/3 rounded bg-muted" />
          </div>
        )}
      </div>

      <div className="mt-4 rounded-3xl border border-border/70 bg-background p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Hashtags</h3>
          {concept.hashtags.length ? <CopyButton text={hashtags} label="Hashtags" /> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {concept.hashtags.length
            ? concept.hashtags.map((h) => (
                <span key={h} className="rounded-full bg-muted px-2.5 py-1 text-[13px] text-foreground/80">
                  {h}
                </span>
              ))
            : [0, 1, 2, 3, 4].map((i) => <span key={i} className="shimmer h-7 w-20 rounded-full bg-muted" />)}
        </div>
      </div>

      {ready ? (
        <div className="mt-4">
          <CopyButton text={`${concept.caption ?? ""}\n\n${hashtags}`} label="Caption + hashtags" className="h-9" />
        </div>
      ) : null}
    </div>
  );
}
