import { ArrowRight, Globe } from "lucide-react";
import Image from "next/image";
import { Reveal } from "./reveal";

/** Real, unedited output. Only list brands that have agreed to be shown. Images live in public/examples (4:5, 864px wide). */
const EXAMPLES = [
  {
    website: "saatelier.in",
    about: "Interior design studio, Mumbai",
    posts: [
      { src: "/examples/atelier-1.webp", alt: "S.A. Atelier post: The future forecast, but make it work for Mumbai square footage." },
      { src: "/examples/atelier-2.webp", alt: "S.A. Atelier post: Beyond the future forecast: Crafting homes that endure." },
      { src: "/examples/atelier-3.webp", alt: "S.A. Atelier post: What makes bespoke joinery last for decades" },
    ],
  },
  {
    website: "phicanvas.brijeshkori.in",
    about: "Our own website",
    posts: [
      { src: "/examples/phicanvas-1.webp", alt: "PhiCanvas post: Generic AI artwork is making your brand invisible." },
      { src: "/examples/phicanvas-2.webp", alt: "PhiCanvas post: Why generic AI generators break your brand identity" },
      { src: "/examples/phicanvas-3.webp", alt: "PhiCanvas post: Prompting isn't a brand strategy." },
    ],
  },
];

export function Examples() {
  return (
    <section id="examples" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
      <Reveal>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Same tool, completely different brands</h2>
          <p className="mt-4 text-lg text-muted-foreground">Each set started with nothing but a website address. These are the designs exactly as PhiCanvas made them.</p>
        </div>
      </Reveal>
      <div className="mt-12 space-y-14">
        {EXAMPLES.map((e) => (
          <Reveal key={e.website}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium shadow-sm">
                <Globe className="size-3.5 text-brand" /> {e.website}
              </span>
              <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
              <span className="text-sm text-muted-foreground">{e.about}</span>
            </div>
            {/* Phones swipe through the set; wider screens show all three. */}
            <div className="-mx-4 mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0">
              {e.posts.map((p) => (
                <Image
                  key={p.src}
                  src={p.src}
                  alt={p.alt}
                  width={864}
                  height={1080}
                  sizes="(min-width: 1152px) 360px, (min-width: 640px) 31vw, 78vw"
                  className="h-auto w-[78%] shrink-0 snap-center rounded-2xl shadow-[0_20px_50px_-25px_rgba(40,25,10,0.45)] ring-1 ring-black/5 sm:w-full"
                />
              ))}
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
