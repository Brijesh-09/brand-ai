import { Brain, Download, Globe, Layers, LayoutTemplate, PenLine, ScanSearch, ShieldCheck, Type, Wand2 } from "lucide-react";
import { Examples } from "@/components/landing/examples";
import { HeroVisual } from "@/components/landing/hero-visual";
import { Reveal } from "@/components/landing/reveal";
import { UrlForm } from "@/components/landing/url-form";
import { TrackView } from "@/components/share/track-view";

const STEPS = [
  { icon: Globe, title: "Enter your website", body: "Paste your URL. No signup, no brand kit, no uploads needed." },
  { icon: ScanSearch, title: "We learn your brand", body: "We read your pages and pull your logo, colors, fonts, products, audience and voice." },
  { icon: Wand2, title: "Get on-brand posts", body: "Three distinct creative concepts, ready to download with captions and hashtags." },
];

const FEATURES = [
  { icon: Brain, title: "Understands your business", body: "Ideas come from your actual products, services and customer problems, not generic templates." },
  { icon: LayoutTemplate, title: "Three genuinely different concepts", body: "Each request explores different compositions, stories and imagery, not just new background colors." },
  { icon: Layers, title: "Posts, carousels and stories", body: "Feed posts, five-slide carousels and 9:16 stories, all in your brand." },
  { icon: Type, title: "Pixel-perfect text", body: "Headlines are typeset by our renderer in your brand fonts, never garbled by an image model." },
  { icon: ShieldCheck, title: "Checked before you see it", body: "Every design is validated for readability, contrast, spelling, clipping and exact dimensions." },
  { icon: Download, title: "Ready to post", body: "Download PNGs or a carousel ZIP and copy your caption and hashtags in one click." },
];

export default function Home() {
  return (
    <div className="relative overflow-hidden">
      <TrackView name="visit" />
      <div className="bg-dots pointer-events-none absolute inset-x-0 top-0 h-[720px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />

      <section className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 pb-20 pt-14 sm:px-6 md:pt-20 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
              <span className="size-1.5 rounded-full bg-gradient-brand" />
              Brand-aware AI content studio
            </span>
          </Reveal>
          <Reveal delay={0.06}>
            <h1 className="mt-5 text-balance text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-6xl">
              Instagram content that looks like{" "}
              <span className="text-brand">your brand</span>
            </h1>
          </Reveal>
          <Reveal delay={0.12}>
            <p className="mt-5 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
              Enter your website. PhiCanvas learns your business, colors, fonts and voice, then creates posts, carousels and stories you’d be proud to publish.
            </p>
          </Reveal>
          <Reveal delay={0.18} className="mt-8 max-w-xl">
            <UrlForm autoFocus />
            <p className="mt-3 pl-2 text-sm text-muted-foreground">Free to try · No signup · Your first 2 posts are on us</p>
          </Reveal>
        </div>
        <HeroVisual />
      </section>

      <Examples />

      <section className="relative border-y border-border/60 bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <Reveal>
            <h2 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">From URL to post in three steps</h2>
          </Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.08}>
                <div className="group relative h-full rounded-3xl border border-border/70 bg-background p-7 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
                  <div className="flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-2xl bg-foreground text-background transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-4deg]">
                      <s.icon className="size-5" />
                    </span>
                    <span className="text-3xl font-semibold tracking-[-0.04em] text-muted-foreground/30">0{i + 1}</span>
                  </div>
                  <h3 className="mt-6 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{s.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Not another generic AI image generator</h2>
            <p className="mt-4 text-lg text-muted-foreground">Every design starts from a real understanding of your business, then gets typeset and checked like a designer would.</p>
          </div>
        </Reveal>
        <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.06}>
              <div className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-background shadow-sm">
                  <f.icon className="size-[18px] text-brand" />
                </span>
                <div>
                  <h3 className="font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{f.body}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="px-4 pb-24 sm:px-6">
        <Reveal>
          <div className="relative mx-auto max-w-4xl overflow-hidden rounded-[2rem] bg-foreground px-6 py-14 text-center text-background sm:px-14">
            <div className="absolute -left-20 -top-24 size-72 rounded-full bg-brand/40 blur-3xl" />
            <div className="absolute -bottom-24 -right-16 size-72 rounded-full bg-brand-2/30 blur-3xl" />
            <div className="relative">
              <PenLine className="mx-auto size-7 opacity-70" />
              <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">See your brand on Instagram in a minute</h2>
              <p className="mx-auto mt-3 max-w-lg text-background/70">Try it free with your own website. No account required.</p>
              <div className="mx-auto mt-8 max-w-xl text-foreground">
                <UrlForm size="md" />
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
