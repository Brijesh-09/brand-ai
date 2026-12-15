import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyButton } from "@/components/generation/copy-button";
import { UrlForm } from "@/components/landing/url-form";
import { SharedSlides } from "@/components/share/shared-slides";
import { TrackView } from "@/components/share/track-view";
import { APP_NAME } from "@/lib/client/api";
import { sharedPost } from "@/lib/share";

const FORMAT = { single: "Instagram post", carousel: "Instagram carousel", story: "Instagram story" } as const;

export async function generateMetadata({ params }: PageProps<"/p/[shareId]">): Promise<Metadata> {
  const { shareId } = await params;
  const post = await sharedPost(shareId);
  // Unlisted: only people with the link should find it.
  const robots = { index: false, follow: false };
  if (!post) return { title: "Link not available", robots };
  const title = post.brandName ? `${FORMAT[post.format]} for ${post.brandName}` : FORMAT[post.format];
  const description = `Made from ${post.website ?? "a website"} with ${APP_NAME}. Try it with your own website, free.`;
  const images = [{ url: `/p/${shareId}/image?card=1&v=${post.version}`, width: 1200, height: 630, alt: title }];
  return {
    title,
    description,
    robots,
    openGraph: { type: "website", siteName: APP_NAME, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

async function SharedPostView({ params }: { params: PageProps<"/p/[shareId]">["params"] }) {
  const { shareId } = await params;
  const post = await sharedPost(shareId);
  if (!post) notFound();
  const name = post.brandName ?? post.website ?? "this brand";
  const slides = post.slides.map((s, i) => ({ ...s, path: `${i + 1}`, url: `/p/${shareId}/image?slide=${i + 1}&v=${post.version}` }));
  const text = [post.caption, post.hashtags.join(" ")].filter(Boolean).join("\n\n");

  return (
    <>
      <TrackView name="share_view" shareId={shareId} />
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:pt-14">
        <SharedSlides slides={slides} alt={post.topic} vertical={post.format === "story"} />
        <div className="min-w-0">
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{FORMAT[post.format]}</span>
          <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">A post idea for {name}</h1>
          <p className="mt-2 text-muted-foreground">
            {APP_NAME} made this {post.website ? <>by reading {post.website}</> : "from a brand profile"}. It&rsquo;s a design concept, not an official post by the brand.
          </p>

          <div className="mt-7 rounded-3xl border border-brand/25 bg-brand/[0.05] p-5">
            <h2 className="text-lg font-semibold">Want one for your brand?</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">Enter your website. It&rsquo;s free and you don&rsquo;t need an account.</p>
            <UrlForm size="md" />
          </div>

          {text ? (
            <div className="mt-4 rounded-3xl border border-border/70 bg-background p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Caption</h2>
                <CopyButton text={text} label="Caption" />
              </div>
              <p className="mt-3 max-h-80 overflow-y-auto whitespace-pre-line break-words text-[15px] leading-relaxed text-foreground/90">{text}</p>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

export default function SharedPostPage({ params }: PageProps<"/p/[shareId]">) {
  return (
    <Suspense fallback={<div className="mx-auto mt-10 aspect-[4/5] w-full max-w-[520px] animate-pulse rounded-[1.75rem] bg-muted" />}>
      <SharedPostView params={params} />
    </Suspense>
  );
}
