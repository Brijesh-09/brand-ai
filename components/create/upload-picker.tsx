"use client";

import { ImagePlus, Loader2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/client/api";
import type { UploadRole, UploadView } from "@/lib/client/types";
import { cn } from "@/lib/utils";

export type PickedUpload = UploadView & { role: UploadRole };

const ROLES: { id: UploadRole; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "We decide how to use it" },
  { id: "subject", label: "Main subject", hint: "Shown whole, exactly as it is" },
  { id: "background", label: "Background", hint: "Full backdrop behind your text" },
  { id: "style", label: "Style reference", hint: "Not shown; guides the look of new imagery" },
];

export const MAX_UPLOADS = 5;

/** Upload a file (validated, stored privately and analysed on the server). */
export async function uploadImage(file: File) {
  const form = new FormData();
  form.append("file", file);
  const r = await api<{ upload: UploadView }>("/api/uploads", { method: "POST", body: form });
  return r.upload;
}

/** Optional images for a post: upload, preview, choose how each is used, remove. */
export function UploadPicker({ value, onChange }: { value: PickedUpload[]; onChange: (v: PickedUpload[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(0);

  async function add(files: FileList | null) {
    const list = Array.from(files ?? []).slice(0, MAX_UPLOADS - value.length);
    if (!list.length) return;
    setPending((n) => n + list.length);
    let next = value;
    await Promise.all(
      list.map(async (f) => {
        try {
          const u = await uploadImage(f);
          next = [...next, { ...u, role: "auto" }];
          onChange(next);
        } catch (err) {
          toast.error(`${f.name}: ${(err as Error).message}`);
        } finally {
          setPending((n) => n - 1);
        }
      }),
    );
  }

  return (
    <div className="rounded-3xl border border-border/70 bg-background p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Your images <span className="font-normal text-muted-foreground">· optional</span></h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Products, people or places to feature. We keep them looking exactly as they are.</p>
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={value.length + pending >= MAX_UPLOADS}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium transition hover:border-foreground/30 disabled:opacity-50"
        >
          <ImagePlus className="size-4" /> Add images
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple
          hidden
          onChange={(e) => {
            void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {value.length || pending ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false}>
            {value.map((u) => (
              <motion.div key={u.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} className="flex gap-3 rounded-2xl border border-border/70 p-2.5">
                <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {u.url ? <img src={u.url} alt={u.analysis?.description ?? "Uploaded image"} className="size-full object-cover" /> : null}
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => onChange(value.filter((x) => x.id !== u.id))}
                    className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs text-muted-foreground">{u.analysis?.description ?? "Image ready"}</p>
                  <label className="sr-only" htmlFor={`role-${u.id}`}>
                    How to use this image
                  </label>
                  <select
                    id={`role-${u.id}`}
                    value={u.role}
                    onChange={(e) => onChange(value.map((x) => (x.id === u.id ? { ...x, role: e.target.value as UploadRole } : x)))}
                    className="mt-2 h-8 w-full rounded-lg border border-border bg-background px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title={ROLES.find((r) => r.id === u.role)?.hint}
                  >
                    {ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                        {r.id === "auto" && u.analysis ? ` (${u.analysis.suggestedRole === "subject" ? "main subject" : u.analysis.suggestedRole})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </motion.div>
            ))}
            {Array.from({ length: pending }).map((_, i) => (
              <div key={`p${i}`} className={cn("flex items-center gap-3 rounded-2xl border border-dashed border-border p-2.5")}>
                <div className="grid size-20 place-items-center rounded-xl bg-muted">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                </div>
                <p className="text-xs text-muted-foreground">Uploading and analysing…</p>
              </div>
            ))}
          </AnimatePresence>
        </div>
      ) : null}
    </div>
  );
}
