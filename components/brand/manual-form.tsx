"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { GoalPicker } from "@/components/app/goal-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client/api";
import type { GoalId } from "@/lib/goals";
import { cn } from "@/lib/utils";

const VIBES = ["Minimal", "Bold", "Playful", "Luxurious", "Warm", "Techy", "Natural", "Professional"];

export function ManualBrandForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState({ businessName: "", website: params.get("website") ?? "", description: "", audience: "", products: "", primaryColor: "#5B3DF5" });
  const [vibes, setVibes] = useState<string[]>([]);
  const [goal, setGoal] = useState<GoalId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.businessName.trim()) return setError("Add your business name.");
    if (form.description.trim().length < 10) return setError("Tell us a little more about what you do.");
    setBusy(true);
    setError(null);
    try {
      await api("/api/brand/manual", { method: "POST", json: { ...form, vibe: vibes.join(", "), ...(goal ? { goal } : {}) } });
      router.push("/brand");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const field = "space-y-2";
  return (
    <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} onSubmit={submit} className="space-y-6 rounded-3xl border border-border/70 bg-background p-6 shadow-sm sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className={field}>
          <label htmlFor="name" className="text-sm font-medium">Business name</label>
          <Input id="name" value={form.businessName} onChange={set("businessName")} maxLength={120} placeholder="Fern & Ember" className="h-11" />
        </div>
        <div className={field}>
          <label htmlFor="site" className="text-sm font-medium">Website <span className="font-normal text-muted-foreground">(optional)</span></label>
          <Input id="site" value={form.website} onChange={set("website")} placeholder="fernandember.com" className="h-11" />
        </div>
      </div>
      <div className={field}>
        <label htmlFor="desc" className="text-sm font-medium">What does your business do?</label>
        <Textarea id="desc" value={form.description} onChange={set("description")} maxLength={1500} rows={3} placeholder="We hand-pour small-batch soy candles inspired by forest walks, sold online and in two shops in Portland." />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className={field}>
          <label htmlFor="aud" className="text-sm font-medium">Who are your customers?</label>
          <Textarea id="aud" value={form.audience} onChange={set("audience")} maxLength={600} rows={2} placeholder="Design-minded 25–45 year olds who love cozy homes" />
        </div>
        <div className={field}>
          <label htmlFor="prod" className="text-sm font-medium">Key products or services</label>
          <Textarea id="prod" value={form.products} onChange={set("products")} maxLength={1000} rows={2} placeholder="Candles, room sprays, gift sets" />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
        <div className={field}>
          <span className="text-sm font-medium">Brand color</span>
          <label className="flex h-11 cursor-pointer items-center gap-3 rounded-lg border border-input px-3">
            <span className="size-6 rounded-md border border-black/10" style={{ background: form.primaryColor }} />
            <span className="font-mono text-sm uppercase">{form.primaryColor}</span>
            <input type="color" value={form.primaryColor} onChange={set("primaryColor")} className="sr-only" />
          </label>
        </div>
        <div className={field}>
          <span className="text-sm font-medium">Brand vibe</span>
          <div className="flex flex-wrap gap-2">
            {VIBES.map((v) => {
              const on = vibes.includes(v);
              return (
                <button
                  type="button"
                  key={v}
                  onClick={() => setVibes((xs) => (on ? xs.filter((x) => x !== v) : [...xs, v].slice(0, 3)))}
                  className={cn("h-9 rounded-full border px-3.5 text-sm transition-all", on ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/40")}
                >
                  {v}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="space-y-2">
        <span className="text-sm font-medium">Main goal for your posts</span>
        <GoalPicker value={goal} onChange={setGoal} />
      </div>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      <div className="flex items-center justify-between gap-4 pt-2">
        <p className="text-xs text-muted-foreground">We'll expand this into a full brand profile you can edit.</p>
        <Button type="submit" disabled={busy} className="h-11 rounded-full px-6">
          {busy ? <Loader2 className="animate-spin" /> : null}
          {busy ? "Building your profile" : "Build my brand profile"}
          {!busy ? <ArrowRight /> : null}
        </Button>
      </div>
    </motion.form>
  );
}
