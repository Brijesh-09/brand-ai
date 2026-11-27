"use client";

import { LayoutDashboard, Library, LogOut, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/app/utils/supabase/client";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { AppLogo } from "./logo";
import { useMe } from "./me-provider";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/create", label: "Create" },
  { href: "/library", label: "Library" },
];

export function SiteHeader() {
  const { me, loading, refresh } = useMe();
  const pathname = usePathname();
  const router = useRouter();
  const isUser = me?.viewer.kind === "user";
  const guestLeft = me?.usage?.kind === "guest" ? Math.max(0, me.usage.posts.limit - me.usage.posts.used) : null;

  async function signOut() {
    await createClient().auth.signOut();
    await refresh();
    router.push("/");
    router.refresh();
  }

  return (
    <>
      {process.env.NODE_ENV !== "production" && me?.setup.missing.length ? (
        <div className="flex items-center justify-center gap-2 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
          <TriangleAlert className="size-3.5 shrink-0" />
          <span>
            Setup needed: add <b>{me.setup.missing.join(", ")}</b> to <code>.env.local</code> and run the Supabase migration.
          </span>
        </div>
      ) : null}
      <header className="glass sticky top-0 z-40 border-b border-border/60">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <AppLogo />
          {isUser ? (
            <nav className="hidden items-center gap-1 md:flex">
              {NAV.map((n) => {
                const active = pathname === n.href || (n.href !== "/" && pathname.startsWith(n.href));
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={cn(
                      "relative rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground",
                      active && "bg-foreground/[0.06] text-foreground",
                    )}
                  >
                    {n.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            {loading ? (
              <div className="h-8 w-28 animate-pulse rounded-full bg-muted" />
            ) : isUser ? (
              <DropdownMenu>
                <DropdownMenuTrigger className="grid size-9 place-items-center rounded-full bg-gradient-brand text-sm font-semibold text-white shadow-sm outline-none ring-offset-2 transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring">
                  {(me?.viewer.email ?? "U").slice(0, 1).toUpperCase()}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{me?.viewer.email}</DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => router.push("/dashboard")}>
                    <LayoutDashboard /> Dashboard
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => router.push("/create")}>
                    <Sparkles /> Create content
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => router.push("/library")}>
                    <Library /> Content library
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={signOut}>
                    <LogOut /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <>
                {guestLeft !== null ? (
                  <span className="hidden rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground sm:inline-flex">
                    {guestLeft} free {guestLeft === 1 ? "post" : "posts"} left
                  </span>
                ) : null}
                <Link href={`/login?next=${encodeURIComponent(pathname === "/" ? "/dashboard" : pathname)}`} className={cn(buttonVariants({ variant: "ghost" }), "h-9 rounded-full px-4")}>
                  Sign in
                </Link>
                <Link href={`/login?mode=signup&next=${encodeURIComponent(pathname === "/" ? "/dashboard" : pathname)}`} className={cn(buttonVariants(), "h-9 rounded-full px-4")}>
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
