"use client";

import { ChartNoAxesColumn, GalleryHorizontalEnd, House, Library, Lock, LogOut, Menu, Palette, Plus, Smartphone, Square, TrendingUp } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { createClient } from "@/app/utils/supabase/client";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuGroup } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { AppLogo } from "./logo";
import { SiteFooter } from "./site-footer";
import { useMe } from "./me-provider";

type NavItem = { href: string; label: string; icon: typeof House; userOnly?: boolean; match?: (p: string) => boolean };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: House, userOnly: true },
  { href: "/create", label: "Create", icon: Plus, match: (p) => p === "/create" },
  { href: "/trends", label: "Trending now", icon: TrendingUp },
  { href: "/library", label: "Library", icon: Library, userOnly: true, match: (p) => p.startsWith("/library") || (p.startsWith("/create/") && p !== "/create") },
  { href: "/brand", label: "Brand kit", icon: Palette, match: (p) => p.startsWith("/brand") || p.startsWith("/scan") },
];

const FORMATS = [
  { id: "single", label: "Post", icon: Square, hint: "4:5" },
  { id: "carousel", label: "Carousel", icon: GalleryHorizontalEnd, hint: "5 slides" },
  { id: "story", label: "Story", icon: Smartphone, hint: "9:16" },
] as const;

function NavLink({ item, active, locked, onNavigate }: { item: NavItem; active: boolean; locked: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={locked ? `/login?mode=signup&next=${encodeURIComponent(item.href)}` : item.href}
      onClick={onNavigate}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors",
        active ? "bg-background font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-border/70" : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
      )}
    >
      {active ? <motion.span layoutId="nav-active" className="absolute -left-3 top-2 h-5 w-[3px] rounded-r-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} /> : null}
      <Icon className={cn("size-4 shrink-0", active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")} />
      <span className="flex-1">{item.label}</span>
      {locked ? <Lock className="size-3 text-muted-foreground/70" /> : null}
    </Link>
  );
}

function UsageCard() {
  const { me } = useMe();
  const u = me?.usage;
  if (!u) return null;
  const left = Math.max(0, u.posts.limit - u.posts.used);
  const pct = u.posts.limit ? Math.min(100, (u.posts.used / u.posts.limit) * 100) : 0;
  return (
    <div className="rounded-xl border border-border/70 bg-background p-3">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium">{u.kind === "guest" ? "Free posts" : "This month"}</span>
        <span className="tabular-nums text-muted-foreground">
          {left} left
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all duration-700", pct >= 90 ? "bg-amber-500" : "bg-brand")} style={{ width: `${pct}%` }} />
      </div>
      {u.kind === "guest" ? (
        <Link href="/login?mode=signup&next=%2Fdashboard" className="mt-3 flex h-8 items-center justify-center rounded-lg bg-foreground text-xs font-medium text-background transition hover:opacity-90">
          Create free account
        </Link>
      ) : (
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          {u.posts.used} of {u.posts.limit} generations used
        </p>
      )}
    </div>
  );
}

function Account() {
  const { me, loading, refresh } = useMe();
  const router = useRouter();
  if (loading) return <div className="h-11 animate-pulse rounded-xl bg-muted" />;
  if (me?.viewer.kind !== "user") {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Link href="/login" className="flex h-9 items-center justify-center rounded-lg border border-border bg-background text-sm font-medium hover:bg-muted">
          Sign in
        </Link>
        <Link href="/login?mode=signup" className="flex h-9 items-center justify-center rounded-lg bg-foreground text-sm font-medium text-background hover:opacity-90">
          Sign up
        </Link>
      </div>
    );
  }
  const email = me.viewer.email ?? "Account";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left outline-none transition hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-xs font-semibold text-background">{email.slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 flex-1 truncate text-sm">{email}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {me.isAdmin ? (
          <DropdownMenuItem onClick={() => router.push("/stats")}>
            <ChartNoAxesColumn /> Stats
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onClick={async () => {
            await createClient().auth.signOut();
            await refresh();
            router.push("/");
            router.refresh();
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { me } = useMe();
  const isUser = me?.viewer.kind === "user";
  const activeFormat = pathname === "/create" ? params.get("format") : null;

  return (
    <div className="flex h-full flex-col gap-6 px-4 py-5">
      <AppLogo className="px-1" />

      <Link
        href="/create"
        onClick={onNavigate}
        className="group flex h-10 items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-medium text-background shadow-sm transition hover:opacity-90 active:scale-[0.99]"
      >
        <Plus className="size-4 transition-transform duration-300 group-hover:rotate-90" /> New content
      </Link>

      <nav className="space-y-0.5 pl-3 -ml-3" aria-label="Main">
        {NAV.map((item) => {
          const active = item.match ? item.match(pathname) : pathname === item.href;
          return <NavLink key={item.href} item={item} active={active && !activeFormat} locked={!!item.userOnly && !isUser && me !== null} onNavigate={onNavigate} />;
        })}
      </nav>

      <div>
        <div className="mb-2 px-2.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">Create a</div>
        <div className="space-y-0.5 pl-3 -ml-3">
          {FORMATS.map((f) => {
            const Icon = f.icon;
            const active = activeFormat === f.id;
            return (
              <Link
                key={f.id}
                href={`/create?format=${f.id}`}
                onClick={onNavigate}
                className={cn(
                  "group flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors",
                  active ? "bg-background font-medium text-foreground ring-1 ring-border/70" : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="flex-1">{f.label}</span>
                <span className="text-[11px] text-muted-foreground/70">{f.hint}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="mt-auto space-y-3">
        <UsageCard />
        <Account />
      </div>
    </div>
  );
}

function SidebarFallback() {
  return (
    <div className="flex h-full flex-col gap-6 px-4 py-5">
      <AppLogo className="px-1" />
      <div className="h-10 rounded-xl bg-foreground/90" />
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-8 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-dvh flex-1">
      <aside className="sticky top-0 hidden h-dvh w-[252px] shrink-0 border-r border-border/70 bg-sidebar-bg lg:block">
        <Suspense fallback={<SidebarFallback />}>
          <SidebarContent />
        </Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="glass sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border/70 px-4 lg:hidden">
          <AppLogo />
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="grid size-9 place-items-center rounded-lg border border-border bg-background">
            <Menu className="size-4" />
          </button>
        </div>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="left" className="w-[280px] bg-sidebar-bg p-0" showCloseButton={false}>
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <Suspense fallback={<SidebarFallback />}>
              <SidebarContent onNavigate={() => setOpen(false)} />
            </Suspense>
          </SheetContent>
        </Sheet>
        <main className="flex flex-1 flex-col">{children}</main>
        <SiteFooter compact />
      </div>
    </div>
  );
}

