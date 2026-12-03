"use client";

import { ArrowRight, ChevronDown, ExternalLink, ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { GoalPicker } from "@/components/app/goal-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/client/api";
import type { BrandView } from "@/lib/client/types";
import type { GoalId } from "@/lib/goals";
import type { BrandProfile } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { AutoTextarea, ChipEditor, ColorField, FontPreview, InlineText, ListEditor } from "./fields";

const ease = [0.22, 1, 0.36, 1] as const;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

const COLOR_KEYS: { key: keyof BrandProfile["colors"]; label: string }[] = [
  { key: "primary", label: "Primary" },
  { key: "secondary", label: "Secondary" },
  { key: "accent", label: "Accent" },
  { key: "background", label: "Background" },
  { key: "text", label: "Text" },
];

/**
 * Onboarding review: a light, at-a-glance brand card plus the goal. Everything else the AI
 * extracted is still editable, folded away under "Fine-tune details".
 */
export function BrandReview() {
  const router = useRouter();
  const [brand, setBrand] = useState<BrandView | null | undefined>(undefined);
  const [draft, setDraft] = useState<BrandProfile | null>(null);
  const [goal, setGoal] = useState<GoalId | null>(null);
  const [saving, setSaving] = useState<"save" | "approve" | null>(null);
  const [uploading, setUploading] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [usePhotos, setUsePhotos] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ brand: BrandView | null }>("/api/brand")
      .then((r) => {
        setBrand(r.brand);
        if (r.brand?.profile) setDraft(r.brand.profile);
        setGoal((r.brand?.goal as GoalId | null) ?? null);
        setLogoUrl(r.brand?.logoSignedUrl ?? null);
        setUsePhotos(!!r.brand?.photosAuthorized);
      })
      .catch(() => setBrand(null));
  }, []);

  const dirty = useMemo(() => !!brand?.profile && !!draft && JSON.stringify(brand.profile) !== JSON.stringify(draft), [brand, draft]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof BrandProfile>(key: K, value: BrandProfile[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  function cleaned(p: BrandProfile): BrandProfile {
    const list = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
    return { ...p, businessName: p.businessName.trim() || "My brand", products: list(p.products), customerProblems: list(p.customerProblems), personality: list(p.personality) };
  }

  async function pickGoal(g: GoalId) {
    const previous = goal;
    setGoal(g);
    try {
      await api("/api/brand/goal", { method: "PUT", json: { goal: g } });
      // Ideas were generated for the old goal: refresh them quietly in the background.
      if (previous !== g) void api("/api/ideas", { method: "POST" }).catch(() => {});
    } catch (err) {
      setGoal(previous);
      toast.error((err as Error).message);
    }
  }

  async function togglePhotos(next: boolean) {
    setUsePhotos(next);
    try {
      await api("/api/brand/photos", { method: "PUT", json: { authorized: next } });
    } catch (err) {
      setUsePhotos(!next);
      toast.error((err as Error).message);
    }
  }

  async function save(approve: boolean) {
    if (!draft) return;
    setSaving(approve ? "approve" : "save");
    try {
      const r = await api<{ brand: BrandView }>("/api/brand", { method: "PATCH", json: { profile: cleaned(draft), approved: approve ? true : undefined } });
      setBrand(r.brand);
      setDraft(r.brand.profile);
      if (approve) router.push("/create");
      else toast.success("Changes saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(null);
    }
  }

  async function uploadLogo(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await api<{ logoUrl: string; logoSignedUrl: string | null }>("/api/brand/logo", { method: "POST", body: form });
      setLogoUrl(r.logoSignedUrl);
      setDraft((d) => (d ? { ...d, logoUrl: r.logoUrl } : d));
      setBrand((b) => (b && b.profile ? { ...b, profile: { ...b.profile, logoUrl: r.logoUrl } } : b));
      toast.success("Logo updated");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  if (brand === undefined) return <ReviewSkeleton />;
  if (!brand || !draft || brand.status !== "ready") {
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
        <div className="grid size-14 place-items-center rounded-2xl bg-muted">
          <ImagePlus className="size-6 text-muted-foreground" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold">No brand profile yet</h1>
        <p className="mt-2 text-muted-foreground">Start by scanning your website.</p>
        <Link href="/" className={cn(buttonVariants(), "mt-6 h-11 rounded-full px-6")}>
          Scan my website
        </Link>
      </div>
    );
  }

  const c = draft.colors;
  const setColor = (k: keyof BrandProfile["colors"], v: string) => set("colors", { ...c, [k]: v });
  const hasLogo = !!(logoUrl && draft.logoUrl);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-32 pt-10 sm:pt-14">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="text-center">
        <p className="text-sm font-medium text-brand">Step 2 of 3</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Meet your brand</h1>
        <p className="mt-2 text-muted-foreground">Look right? You can tweak anything later.</p>
      </motion.div>

      {/* Brand card */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease, delay: 0.08 }}
        className="mt-8 overflow-hidden rounded-[1.75rem] border border-border/70 bg-background shadow-[0_24px_60px_-30px_rgba(30,20,70,0.3)]"
      >
        {/* Palette stripe: each band is a color picker */}
        <div className="flex h-16">
          {COLOR_KEYS.map(({ key, label }) => (
            <label key={key} className="group relative flex-1 cursor-pointer transition-[flex] duration-300 hover:flex-[1.6]" style={{ background: c[key] }} title={`${label} ${c[key]}`}>
              <span className="absolute inset-x-0 bottom-1.5 text-center font-mono text-[10px] uppercase opacity-0 mix-blend-difference transition-opacity group-hover:opacity-100" style={{ color: "#fff" }}>
                {c[key]}
              </span>
              <input type="color" aria-label={`${label} color`} value={c[key]} onChange={(e) => setColor(key, e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" />
            </label>
          ))}
        </div>

        <div className="p-6 sm:p-7">
          <div className="flex items-start gap-5">
            <div className="group relative shrink-0">
              <div className="grid size-20 place-items-center overflow-hidden rounded-2xl border border-border/70 bg-[repeating-conic-gradient(#f4f4f5_0%_25%,#fff_0%_50%)] bg-[length:12px_12px] p-2">
                {hasLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl!} alt={`${draft.businessName} logo`} className="max-h-full max-w-full object-contain" />
                ) : (
                  <FontPreview family={draft.fonts.heading} sample={draft.businessName.slice(0, 2)} weight={700} className="text-2xl" />
                )}
                {uploading ? (
                  <div className="absolute inset-0 grid place-items-center bg-background/80">
                    <Loader2 className="size-5 animate-spin" />
                  </div>
                ) : null}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
              <div className="absolute -bottom-2 left-1/2 flex -translate-x-1/2 gap-1 rounded-full border border-border bg-background p-0.5 opacity-0 shadow-sm transition group-hover:opacity-100 focus-within:opacity-100">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label={hasLogo ? "Replace logo" : "Upload logo"} className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                  <Upload className="size-3" />
                </button>
                {draft.logoUrl ? (
                  <button type="button" onClick={() => set("logoUrl", null)} aria-label="Remove logo" className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                    <Trash2 className="size-3" />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <InlineText ariaLabel="Business name" value={draft.businessName} onChange={(v) => set("businessName", v)} maxLength={120} className="text-2xl font-semibold tracking-tight" />
              <InlineText ariaLabel="Tagline" value={draft.tagline} onChange={(v) => set("tagline", v)} placeholder="Tagline" className="text-[15px] text-muted-foreground" />
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{draft.industry}</span>
                {brand.websiteUrl ? (
                  <a href={brand.websiteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
                    {new URL(brand.websiteUrl).hostname.replace(/^www\./, "")} <ExternalLink className="size-3" />
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-border/60 pt-5">
            <div className="min-w-0">
              <FontPreview family={draft.fonts.heading} sample="Aa" weight={700} className="text-3xl leading-none" />
              <div className="mt-1.5 text-xs text-muted-foreground">
                {draft.fonts.heading} · {draft.fonts.body}
              </div>
            </div>
            <div className="max-w-[70%]">
              <ChipEditor items={draft.personality} onChange={(v) => set("personality", v)} />
            </div>
          </div>
        </div>
      </motion.section>

      {/* Goal */}
      <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: 0.16 }} className="mt-6">
        <h2 className="mb-3 text-sm font-medium">What should your posts do for you?</h2>
        <GoalPicker value={goal} onChange={pickGoal} />
      </motion.section>

      {brand.photos.length ? (
        <motion.label
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease, delay: 0.2 }}
          className="mt-4 flex cursor-pointer items-center gap-4 rounded-2xl border border-border/70 bg-background p-3.5 transition hover:border-foreground/25"
        >
          <div className="flex -space-x-2">
            {brand.photos.slice(0, 4).map((p, i) =>
              p.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={p.url} alt={p.description} className="size-10 rounded-lg border-2 border-background object-cover shadow-sm" />
              ) : null,
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">Use photos from my website</div>
            <div className="truncate text-xs text-muted-foreground">
              {brand.photos.length} found. We&apos;ll mix them with generated imagery where they fit.
            </div>
          </div>
          <input type="checkbox" className="peer sr-only" checked={usePhotos} onChange={(e) => togglePhotos(e.target.checked)} />
          <span className="relative h-6 w-10 shrink-0 rounded-full bg-muted transition-colors peer-checked:bg-brand after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
        </motion.label>
      ) : null}

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }} className="mt-8 flex flex-col items-center gap-3">
        <Button onClick={() => save(true)} disabled={!!saving} className="h-12 w-full max-w-sm rounded-full text-[15px]">
          {saving === "approve" ? <Loader2 className="size-4 animate-spin" /> : null}
          Looks good, let&apos;s create <ArrowRight className="size-4" />
        </Button>
        <button onClick={() => setDetails((d) => !d)} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground" aria-expanded={details}>
          Fine-tune details <ChevronDown className={cn("size-4 transition-transform duration-300", details && "rotate-180")} />
        </button>
      </motion.div>

      <AnimatePresence initial={false}>
        {details ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
            <div className="mt-4 space-y-6 rounded-3xl border border-border/70 bg-background p-6 sm:p-7">
              <Field label="What you do">
                <AutoTextarea ariaLabel="Business description" value={draft.description} onChange={(v) => set("description", v)} className="text-[15px]" />
              </Field>
              <Field label="Voice & tone">
                <AutoTextarea ariaLabel="Voice and tone" value={draft.voice} onChange={(v) => set("voice", v)} maxLength={400} className="text-[15px]" />
              </Field>
              <div className="grid gap-6 sm:grid-cols-2">
                <Field label="Audience">
                  <AutoTextarea ariaLabel="Target audience" value={draft.targetAudience} onChange={(v) => set("targetAudience", v)} className="text-[15px]" />
                </Field>
                <Field label="Positioning">
                  <AutoTextarea ariaLabel="Positioning" value={draft.positioning} onChange={(v) => set("positioning", v)} className="text-[15px]" />
                </Field>
              </div>
              <Field label="Products & services">
                <ListEditor ariaLabel="Product or service" items={draft.products} onChange={(v) => set("products", v)} placeholder="Add product or service" max={12} />
              </Field>
              <Field label="Customer problems & interests">
                <ListEditor ariaLabel="Customer problem" items={draft.customerProblems} onChange={(v) => set("customerProblems", v)} placeholder="Add a problem" max={8} />
              </Field>
              <div className="grid gap-6 sm:grid-cols-2">
                <Field label="Visual style">
                  <AutoTextarea ariaLabel="Visual style" value={draft.visualStyle} onChange={(v) => set("visualStyle", v)} maxLength={400} className="text-[15px]" />
                </Field>
                <Field label="Imagery">
                  <AutoTextarea ariaLabel="Imagery style" value={draft.imageryStyle} onChange={(v) => set("imageryStyle", v)} maxLength={400} className="text-[15px]" />
                </Field>
              </div>
              <Field label="Colors">
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {COLOR_KEYS.map(({ key, label }) => (
                    <ColorField key={key} label={label} value={c[key]} onChange={(v) => setColor(key, v)} />
                  ))}
                </div>
              </Field>
              <div className="grid gap-6 sm:grid-cols-2">
                <Field label="Heading font (Google Fonts)">
                  <InlineText ariaLabel="Heading font" value={draft.fonts.heading} onChange={(v) => set("fonts", { ...draft.fonts, heading: v })} className="text-[15px]" />
                </Field>
                <Field label="Body font (Google Fonts)">
                  <InlineText ariaLabel="Body font" value={draft.fonts.body} onChange={(v) => set("fonts", { ...draft.fonts, body: v })} className="text-[15px]" />
                </Field>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {dirty ? (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
            <div className="flex items-center gap-3 rounded-full border border-border bg-foreground py-2 pl-5 pr-2 text-background shadow-2xl">
              <span className="text-sm">Unsaved changes</span>
              <Button variant="ghost" size="sm" className="rounded-full text-background hover:bg-background/10 hover:text-background" onClick={() => brand.profile && setDraft(brand.profile)}>
                Discard
              </Button>
              <Button size="sm" className="rounded-full bg-background px-4 text-foreground hover:bg-background/90" onClick={() => save(false)} disabled={!!saving}>
                {saving === "save" ? <Loader2 className="animate-spin" /> : null} Save
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function ReviewSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-14">
      <Skeleton className="mx-auto h-4 w-20" />
      <Skeleton className="mx-auto mt-3 h-9 w-64" />
      <Skeleton className="mt-8 h-72 rounded-[1.75rem]" />
      <div className="mt-6 grid grid-cols-2 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
