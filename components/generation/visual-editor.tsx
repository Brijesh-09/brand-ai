"use client";

import { Check, ImagePlus, Images, Loader2, Palette, Search, Sparkles, Store, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { uploadImage } from "@/components/create/upload-picker";
import { useMe } from "@/components/app/me-provider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/client/api";
import type { BrandView, UploadView } from "@/lib/client/types";
import type { ContentFormat } from "@/lib/schemas";
import { cn } from "@/lib/utils";

type Source = "generate" | "stock" | "brand" | "upload" | "abstract";

const SOURCES: { id: Source; label: string; icon: typeof Sparkles }[] = [
  { id: "generate", label: "New AI image", icon: Sparkles },
  { id: "stock", label: "Stock photo", icon: Search },
  { id: "brand", label: "Website photo", icon: Store },
  { id: "upload", label: "Your image", icon: Upload },
  { id: "abstract", label: "Designed backdrop", icon: Palette },
];

const ABSTRACTS = [
  { id: "gradient", label: "Gradient" },
  { id: "mesh", label: "Soft mesh" },
  { id: "texture", label: "Paper texture" },
  { id: "shapes", label: "Shapes" },
  { id: "bokeh", label: "Bokeh lights" },
  { id: "lines", label: "Flowing lines" },
] as const;

/**
 * Replace or regenerate only the visual of a concept. Text, layout and brand styling stay as they
 * are; the server swaps the image(s) and re-renders.
 */
export function VisualEditor({
  open,
  onOpenChange,
  conceptId,
  format,
  slideCount,
  currentSlide,
  onStarted,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conceptId: string;
  format: ContentFormat;
  slideCount: number;
  currentSlide: number;
  onStarted: () => void;
}) {
  const { me } = useMe();
  const stock = !!me?.features?.stock;
  const multi = slideCount > 1;
  const [target, setTarget] = useState<"all" | number>(multi && format === "reel" ? currentSlide : multi ? currentSlide : "all");
  const [source, setSource] = useState<Source>("generate");
  const [prompt, setPrompt] = useState("");
  const [query, setQuery] = useState("");
  const [abstract, setAbstract] = useState<(typeof ABSTRACTS)[number]["id"]>("mesh");
  const [brand, setBrand] = useState<BrandView | null>(null);
  const [uploads, setUploads] = useState<UploadView[] | null>(null);
  const [photo, setPhoto] = useState<number | null>(null);
  const [upload, setUpload] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (source === "brand" && !brand) api<{ brand: BrandView | null }>("/api/brand").then((r) => setBrand(r.brand)).catch(() => {});
    if (source === "upload" && !uploads) api<{ uploads: UploadView[] }>("/api/uploads").then((r) => setUploads(r.uploads)).catch(() => setUploads([]));
  }, [open, source, brand, uploads]);

  async function addFile(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      const u = await uploadImage(f);
      setUploads((l) => [u, ...(l ?? [])]);
      setUpload(u.id);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  const ready =
    source === "generate" || source === "abstract" || (source === "stock" && stock) || (source === "brand" && photo !== null) || (source === "upload" && !!upload);

  async function submit() {
    setBusy(true);
    try {
      await api(`/api/concepts/${conceptId}/visual`, {
        method: "POST",
        json: {
          slides: target === "all" ? undefined : [target],
          source,
          prompt: source === "generate" && prompt.trim() ? prompt.trim() : undefined,
          query: source === "stock" && query.trim() ? query.trim() : undefined,
          brandPhoto: source === "brand" ? photo : undefined,
          uploadId: source === "upload" ? upload : undefined,
          abstract: source === "abstract" ? abstract : undefined,
        },
      });
      toast("Swapping the visual. Your text and layout stay the same.");
      onStarted();
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const noun = format === "reel" ? "scene" : "slide";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Change visual</DialogTitle>
          <DialogDescription>Only the image changes. Your text, layout and brand styling stay exactly as they are.</DialogDescription>
        </DialogHeader>

        {multi ? (
          <div className="flex flex-wrap gap-1.5">
            <Chip on={target === "all"} onClick={() => setTarget("all")}>
              All {noun}s
            </Chip>
            {Array.from({ length: slideCount }).map((_, i) => (
              <Chip key={i} on={target === i} onClick={() => setTarget(i)}>
                {noun === "scene" ? "Scene" : "Slide"} {i + 1}
              </Chip>
            ))}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSource(s.id)}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center text-xs font-medium transition",
                source === s.id ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/30",
              )}
            >
              <s.icon className="size-4" />
              {s.label}
            </button>
          ))}
        </div>

        <div className="min-h-28">
          {source === "generate" ? (
            <label className="block">
              <span className="text-xs font-medium text-muted-foreground">Describe what you'd like (optional)</span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value.slice(0, 400))}
                rows={3}
                placeholder="e.g. a close-up of fluted teak panels in warm evening light"
                className="mt-1.5 w-full resize-none rounded-xl border border-border bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <span className="text-xs text-muted-foreground">Leave empty for a fresh take on the current brief.</span>
            </label>
          ) : null}

          {source === "stock" ? (
            stock ? (
              <label className="block">
                <span className="text-xs font-medium text-muted-foreground">Search (optional)</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value.slice(0, 80))}
                  placeholder="e.g. modern living room evening"
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span className="text-xs text-muted-foreground">From {me?.features?.stockProviders.map((p) => p[0].toUpperCase() + p.slice(1)).join(" and ")}. Leave empty to search from the current brief.</span>
              </label>
            ) : (
              <p className="rounded-xl bg-muted px-3 py-3 text-sm text-muted-foreground">Stock photos aren't set up yet. Add a free Pexels or Pixabay API key on the server to enable them.</p>
            )
          ) : null}

          {source === "brand" ? (
            brand === null ? (
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            ) : !brand.photosAuthorized || brand.photos.length === 0 ? (
              <p className="rounded-xl bg-muted px-3 py-3 text-sm text-muted-foreground">
                {brand.photos.length ? "Turn on “Use photos from my website” in your " : "No website photos were found. Upload your own, or check your "}
                <Link href="/brand" className="font-medium text-foreground underline-offset-2 hover:underline">
                  brand kit
                </Link>
                .
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {brand.photos.map((p, i) => (
                  <Thumb key={i} url={p.url} alt={p.description} on={photo === i} onClick={() => setPhoto(i)} />
                ))}
              </div>
            )
          ) : null}

          {source === "upload" ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="grid aspect-square place-items-center rounded-xl border border-dashed border-border text-xs text-muted-foreground transition hover:border-foreground/30"
              >
                {uploading ? <Loader2 className="size-5 animate-spin" /> : <span className="flex flex-col items-center gap-1"><ImagePlus className="size-5" />Upload</span>}
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={(e) => void addFile(e.target.files?.[0])} />
              {(uploads ?? []).map((u) => (
                <Thumb key={u.id} url={u.url} alt={u.analysis?.description ?? "Your image"} on={upload === u.id} onClick={() => setUpload(u.id)} />
              ))}
              {uploads === null ? <Loader2 className="m-auto size-5 animate-spin text-muted-foreground" /> : null}
            </div>
          ) : null}

          {source === "abstract" ? (
            <div className="flex flex-wrap gap-1.5">
              {ABSTRACTS.map((a) => (
                <Chip key={a.id} on={abstract === a.id} onClick={() => setAbstract(a.id)}>
                  {a.label}
                </Chip>
              ))}
              <p className="mt-2 basis-full text-xs text-muted-foreground">A backdrop designed in your brand colours, ideal behind bold type.</p>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-4">
          <button type="button" onClick={() => onOpenChange(false)} className="h-10 rounded-full px-4 text-sm font-medium text-muted-foreground hover:text-foreground">
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!ready || busy}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Images className="size-4" />} Replace visual
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("h-8 rounded-full border px-3 text-xs font-medium transition", on ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/30")}>
      {children}
    </button>
  );
}

function Thumb({ url, alt, on, onClick }: { url: string | null; alt: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={alt} className={cn("relative aspect-square overflow-hidden rounded-xl border-2 bg-muted transition", on ? "border-foreground" : "border-transparent hover:border-foreground/30")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={alt} className="size-full object-cover" /> : null}
      {on ? (
        <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-foreground text-background">
          <Check className="size-3" strokeWidth={3} />
        </span>
      ) : null}
    </button>
  );
}
