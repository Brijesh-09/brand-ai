"use client";

import { MessageSquareText } from "lucide-react";
import Link from "next/link";
import { APP_NAME, FEEDBACK_EMAIL } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { LogoMark } from "./logo";

/** mailto: link with a ready-made subject and template, including the page the user was on. */
export function feedbackHref(path: string) {
  const subject = `${APP_NAME} feedback`;
  const body = [
    "Hi! Here's my feedback:",
    "",
    "What I was trying to do:",
    "",
    "What happened (or what I'd love to see):",
    "",
    "",
    `Page: ${path}`,
  ].join("\n");
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Site-wide footer with a suggestion/feedback call to action that opens the visitor's email app. */
export function SiteFooter({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <footer className={cn("border-t border-border/70", compact ? "px-4 py-5 sm:px-6" : "px-4 py-10 sm:px-6", className)}>
      <div className={cn("mx-auto flex w-full max-w-6xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between")}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <LogoMark className="size-6" />
            <span>{APP_NAME} · Free beta</span>
            <span aria-hidden>·</span>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms
            </Link>
          </div>
          {compact ? null : (
            <div className="flex flex-wrap items-center gap-3">
              {/* IndieShip launch badge (shows live upvotes; needed for the IndieShip home page listing). */}
              <a href="https://indieship.app/products/phicanvas" target="_blank" rel="noopener" className="w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="https://indieship.app/badges/phicanvas.svg?theme=light" alt="Featured on IndieShip" width={260} height={54} className="h-auto max-w-full" />
              </a>
              {/* wentlive.today listing badge (attributes must stay exactly as provided). */}
              <a href="https://wentlive.today/" title="Listed on wentlive.today">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="https://wentlive.today/badges/8cb5c4e8-5e79-4a0b-96bb-7ec376960c42/dark.svg" alt="Listed on wentlive.today" width="240" height="64" />
              </a>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <p className="text-sm text-muted-foreground">Have an idea or found a bug? We read every message.</p>
          <a
            href={feedbackHref("/")}
            // The page path is added when clicked, so server and client render the same markup.
            onClick={(e) => {
              e.currentTarget.href = feedbackHref(window.location.pathname);
            }}
            className="inline-flex h-9 w-fit items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium transition hover:border-foreground/30 hover:shadow-sm"
          >
            <MessageSquareText className="size-4 text-brand" /> Send feedback
          </a>
        </div>
      </div>
    </footer>
  );
}
