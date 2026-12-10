import type { ReactNode } from "react";

export const LEGAL_UPDATED = "December 10, 2026";

/** Shared layout for the privacy policy and terms: readable measure, clear headings. */
export function LegalPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-2xl px-4 py-14 sm:px-6 sm:py-20">
      <p className="text-sm font-medium text-brand">Last updated {LEGAL_UPDATED}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      <div className="mt-4 text-[15px] leading-relaxed text-muted-foreground">{intro}</div>
      <div className="legal mt-10 space-y-9 text-[15px] leading-relaxed text-foreground/90 [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </article>
  );
}
