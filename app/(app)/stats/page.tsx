import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { BrandProfile } from "@/lib/schemas";
import { peekViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/track";
import { cn } from "@/lib/utils";

export const metadata = { title: "Stats", robots: { index: false } };

type Count = { people: number; total: number };
type Stats = {
  stages: Partial<Record<string, Count>>;
  returned: number;
  sources: { source: string; visitors: number; scans: number; posts: number; downloads: number; signups: number }[];
  shares: Record<string, { views: number; scans: number }>;
};

const STEPS = [
  { key: "scan", label: "Scanned a website" },
  { key: "scan_done", label: "Scan finished" },
  { key: "post", label: "Asked for a post" },
  { key: "post_done", label: "Got a finished post" },
  { key: "download", label: "Downloaded" },
  { key: "signup", label: "Signed up" },
];
const RANGES = [7, 30, 90];

const TH = "px-3 py-2 text-right font-medium first:pl-0 first:text-left";
const TD = "px-3 py-2.5 text-right tabular-nums first:pl-0 first:text-left";

async function StatsView({ searchParams }: { searchParams: PageProps<"/stats">["searchParams"] }) {
  const viewer = await peekViewer();
  if (!isAdmin(viewer)) notFound();
  const asked = Number((await searchParams).days);
  const days = RANGES.includes(asked) ? asked : 30;

  const db = supabaseAdmin();
  const [{ data, error }, { data: shared }] = await Promise.all([
    db.rpc("funnel_stats", { p_days: days }),
    db.from("concepts").select("share_id, shared_at, generations(topic, brands(profile, website_url))").not("share_id", "is", null).order("shared_at", { ascending: false }).limit(50),
  ]);
  if (error) {
    return (
      <p className="mt-8 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
        Tracking isn&rsquo;t set up yet. Run <code>supabase/migrations/20261215000000_funnel_and_sharing.sql</code> in the Supabase SQL editor.
      </p>
    );
  }

  const s = data as Stats;
  const people = (k: string) => s.stages[k]?.people ?? 0;
  // Shared posts are a second way in, so both count as arrivals.
  const funnel = [
    { label: "Visited the homepage", n: people("visit") },
    { label: "Opened a shared post", n: people("share_view") },
    ...STEPS.map((x) => ({ label: x.label, n: people(x.key) })),
    { label: "Came back another day", n: s.returned },
  ];
  const max = Math.max(1, ...funnel.map((f) => f.n));

  return (
    <>
      <div className="mt-5 flex gap-1.5">
        {RANGES.map((r) => (
          <Link key={r} href={`/stats?days=${r}`} className={cn("rounded-full border px-3.5 py-1.5 text-sm", r === days ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground/30")}>
            {r} days
          </Link>
        ))}
      </div>

      <section className="mt-6 rounded-3xl border border-border/70 bg-background p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold">Funnel</h2>
        <p className="mt-1 text-sm text-muted-foreground">People at each step. Your own signed-in activity isn&rsquo;t counted.</p>
        <ul className="mt-5 space-y-3">
          {funnel.map((f) => (
            <li key={f.label} className="grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-3 text-sm sm:grid-cols-[13rem_1fr_3rem]">
              <span>{f.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${(f.n / max) * 100}%` }} />
              </span>
              <span className="text-right font-medium tabular-nums">{f.n}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-4 rounded-3xl border border-border/70 bg-background p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold">Where people came from</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add <code>?ref=name</code> to any link you post to see it here. Steps are matched within the same day.
        </p>
        {s.sources.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  {["Source", "Visitors", "Scanned", "Got a post", "Downloaded", "Signed up"].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {s.sources.map((r) => (
                  <tr key={r.source}>
                    {[r.source, r.visitors, r.scans, r.posts, r.downloads, r.signups].map((v, i) => (
                      <td key={i} className={TD}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">No visits recorded in this period.</p>
        )}
      </section>

      <section className="mt-4 rounded-3xl border border-border/70 bg-background p-5 shadow-sm sm:p-6">
        <h2 className="font-semibold">Shared posts</h2>
        <p className="mt-1 text-sm text-muted-foreground">See whether someone you sent a post to has opened it.</p>
        {shared?.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  {["Post", "Opened by", "Then scanned"].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {shared.map((c) => {
                  const g = c.generations as unknown as { topic: string; brands: { profile: BrandProfile | null; website_url: string | null } | null } | null;
                  const n = s.shares[c.share_id as string];
                  return (
                    <tr key={c.share_id as string}>
                      <td className={TD}>
                        <a href={`/p/${c.share_id}`} target="_blank" rel="noopener" className="font-medium underline-offset-2 hover:underline">
                          {g?.brands?.profile?.businessName ?? g?.brands?.website_url ?? "Untitled"}
                        </a>
                        <span className="block text-xs text-muted-foreground">{g?.topic}</span>
                      </td>
                      <td className={TD}>{n?.views ?? 0}</td>
                      <td className={TD}>{n?.scans ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">Nothing shared yet. Open a post and choose Share link.</p>
        )}
      </section>
    </>
  );
}

export default function StatsPage({ searchParams }: PageProps<"/stats">) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-24 pt-8 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Stats</h1>
      <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-3xl bg-muted" />}>
        <StatsView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
