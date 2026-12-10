"use client";

import { ArrowLeft, PencilLine, RotateCcw, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { GoalPicker } from "@/components/app/goal-picker";
import { useMe } from "@/components/app/me-provider";
import { usePoll } from "@/hooks/use-poll";
import { api, ApiError } from "@/lib/client/api";
import type { BrandView, JobView } from "@/lib/client/types";
import type { GoalId } from "@/lib/goals";
import { cn } from "@/lib/utils";
import { ScannerVisual } from "./scanner-visual";
import { stepProgress } from "./step-list";

export function ScanFlow() {
  const { jobId } = useParams<{ jobId: string }>();
  const router = useRouter();
  const { refresh } = useMe();
  const [job, setJob] = useState<JobView | null>(null);
  const [notFound, setNotFound] = useState<false | "missing" | "sign_in">(false);
  // Opened from another device or browser: the scan belongs to someone else's guest session.
  const [shared, setShared] = useState(false);
  const [continueError, setContinueError] = useState<string | null>(null);
  const [website, setWebsite] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [goal, setGoal] = useState<GoalId | null>(null);

  async function pickGoal(g: GoalId) {
    setGoal(g);
    await api("/api/brand/goal", { method: "PUT", json: { goal: g } }).catch(() => setGoal(null));
  }
  const [started] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const running = !notFound && !continueError && (!job || job.status === "queued" || job.status === "running");

  usePoll(
    async () => {
      try {
        const j = await api<JobView & { shared?: boolean; website?: string | null }>(`/api/jobs/${jobId}`);
        setJob(j);
        if (j.shared) {
          setShared(true);
          if (j.website) setWebsite(j.website);
        }
        if (j.status === "succeeded") {
          if (j.shared) {
            // Copy the finished brand profile to this device, then carry on as usual.
            try {
              await api(`/api/scan/${jobId}/continue`, { method: "POST" });
            } catch (err) {
              setContinueError((err as Error).message);
              return;
            }
          }
          void refresh(); // the scan may have issued a guest id: show the free-post allowance
          setTimeout(() => router.replace("/brand"), 900);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) setNotFound(err.code === "sign_in" ? "sign_in" : "missing");
      }
    },
    1400,
    running,
  );

  useEffect(() => {
    api<{ brand: BrandView | null }>("/api/brand")
      .then((r) => {
        if (r.brand?.websiteUrl) setWebsite((w) => w ?? r.brand!.websiteUrl);
        if (r.brand?.goal) setGoal(r.brand.goal as GoalId);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running, started]);

  const domain = website ? new URL(website).hostname.replace(/^www\./, "") : "your website";
  const steps = job?.steps ?? [];
  const activeIndex = Math.max(0, steps.findIndex((s) => s.status === "active"));
  const stage = job?.status === "succeeded" ? steps.length + 1 : steps.filter((s) => s.status === "done").length + (activeIndex >= 0 ? 0 : 0);
  const progress = job ? stepProgress(steps, job.status) : 3;
  const failed = job?.status === "failed";
  const currentLabel = job?.status === "succeeded" ? "Done" : (steps.find((st) => st.status === "active")?.label ?? "Starting") + "…";

  async function retry() {
    if (!website) return router.push("/");
    setRetrying(true);
    try {
      const { jobId: next } = await api<{ jobId: string }>("/api/scan", { method: "POST", json: { url: website } });
      router.replace(`/scan/${next}`);
    } catch (err) {
      setRetrying(false);
      setJob((j) => (j ? { ...j, error: (err as Error).message } : j));
    }
  }

  if (notFound || continueError) {
    const signIn = notFound === "sign_in";
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
        <h1 className="text-2xl font-semibold">{signIn ? "Sign in to see this scan" : continueError ? "We couldn't open this scan here" : "We couldn't find this scan"}</h1>
        <p className="mt-2 text-muted-foreground">
          {signIn
            ? "This brand belongs to an account. Sign in with the same email to pick up where you left off on any device."
            : (continueError ?? "The link may be incomplete or the scan was removed. You can scan your website again in about a minute.")}
        </p>
        <Link href={signIn ? `/login?next=${encodeURIComponent("/brand")}` : "/"} className={cn(buttonVariants(), "mt-6 h-10 rounded-full px-5")}>
          {signIn ? "Sign in" : "Start a new scan"}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 items-center gap-12 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-20">
      <ScannerVisual domain={domain} stage={stage} />

      <div>
        <AnimatePresence mode="wait">
          {failed ? (
            <motion.div key="failed" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <span className="grid size-11 place-items-center rounded-2xl bg-amber-100 text-amber-700">
                <TriangleAlert className="size-5" />
              </span>
              <h1 className="mt-5 text-3xl font-semibold tracking-tight">We couldn't finish scanning {domain}</h1>
              <p className="mt-3 text-muted-foreground">{job?.error ?? "Something went wrong."}</p>
              <p className="mt-2 text-sm text-muted-foreground">No problem — tell us about your business in a few fields and we'll build your brand profile from that.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={`/brand/manual${website ? `?website=${encodeURIComponent(website)}` : ""}`} className={cn(buttonVariants(), "h-11 rounded-full px-5")}>
                  <PencilLine className="size-4" /> Enter details manually
                </Link>
                <button onClick={retry} disabled={retrying} className={cn(buttonVariants({ variant: "outline" }), "h-11 rounded-full px-5")}>
                  <RotateCcw className={cn("size-4", retrying && "animate-spin")} /> Try again
                </button>
                <Link href="/" className={cn(buttonVariants({ variant: "ghost" }), "h-11 rounded-full px-4")}>
                  <ArrowLeft className="size-4" /> Different website
                </Link>
              </div>
            </motion.div>
          ) : (
            <motion.div key="running" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <p className="text-sm font-medium text-brand">{job?.status === "succeeded" ? "All done" : "Analyzing"}</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                {job?.status === "succeeded" ? "Your brand profile is ready" : `Getting to know ${domain}`}
              </h1>
              <p className="mt-2 text-muted-foreground">{job?.status === "succeeded" ? "Taking you to review it…" : "Usually under a minute."}</p>
              {shared ? <p className="mt-2 text-sm text-muted-foreground">Continuing the scan you started on another device. We'll save the brand profile here too.</p> : null}

              <div className="mt-7 h-1.5 overflow-hidden rounded-full bg-muted">
                <motion.div className="h-full rounded-full bg-gradient-brand" initial={{ width: "3%" }} animate={{ width: `${progress}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3 text-sm">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={currentLabel}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.25 }}
                    className="truncate text-muted-foreground"
                  >
                    {currentLabel}
                  </motion.span>
                </AnimatePresence>
                <span className="shrink-0 tabular-nums text-xs text-muted-foreground/70">{elapsed}s</span>
              </div>

              {job?.status !== "succeeded" && !shared ? (
                <div className="mt-8">
                  <p className="mb-3 text-sm font-medium">{goal ? "Got it. We'll tailor every post to this." : "Meanwhile, what's your main goal?"}</p>
                  <GoalPicker value={goal} onChange={pickGoal} />
                </div>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
