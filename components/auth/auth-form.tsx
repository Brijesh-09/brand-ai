"use client";

import Link from "next/link";
import { ArrowRight, Loader2, Mail, MailCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/app/utils/supabase/client";
import { useMe } from "@/components/app/me-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

function friendly(msg: string) {
  if (/invalid login/i.test(msg)) return "That email and password don't match.";
  if (/already registered|already exists/i.test(msg)) return "An account with this email already exists. Try signing in.";
  if (/email not confirmed/i.test(msg)) return "Please confirm your email first. Check your inbox for the link.";
  if (/rate limit/i.test(msg)) return "Too many attempts. Please wait a minute and try again.";
  return msg;
}

export function AuthForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { refresh } = useMe();
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "link" | null>(null);
  const [error, setError] = useState<string | null>(params.get("error") === "link" ? "That sign-in link is invalid or has expired. Please try again." : null);
  const [sent, setSent] = useState<null | "confirm" | "link">(null);
  const rawNext = params.get("next") ?? "/dashboard";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  // Email links may open in another browser: carry a signed claim token so guest work still moves over.
  const redirectTo = async () => {
    const { token } = await api<{ token: string | null }>("/api/claim-token").catch(() => ({ token: null }));
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}${token ? `&claim=${encodeURIComponent(token)}` : ""}`;
  };

  async function finish() {
    await api("/api/claim", { method: "POST" }).catch(() => null);
    await refresh();
    router.push(next);
    router.refresh();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Passwords need at least 8 characters.");
    setBusy("password");
    try {
      const supabase = createClient();
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: await redirectTo() } });
        if (error) throw error;
        if (data.session) return await finish();
        setSent("confirm");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await finish();
      }
    } catch (err) {
      setError(friendly((err as Error).message));
    } finally {
      setBusy(null);
    }
  }

  async function magicLink() {
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter your email first, then we'll send you a link.");
    setBusy("link");
    try {
      const { error } = await createClient().auth.signInWithOtp({ email, options: { emailRedirectTo: await redirectTo() } });
      if (error) throw error;
      setSent("link");
    } catch (err) {
      setError(friendly((err as Error).message));
    } finally {
      setBusy(null);
    }
  }

  if (sent) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
          <MailCheck className="size-6" />
        </div>
        <h2 className="mt-5 text-xl font-semibold">Check your inbox</h2>
        <p className="mt-2 text-muted-foreground">
          We sent a {sent === "confirm" ? "confirmation" : "sign-in"} link to <b className="text-foreground">{email}</b>. Open it on this device and your brand and posts will be waiting.
        </p>
        <button onClick={() => setSent(null)} className="mt-6 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Use a different email
        </button>
      </motion.div>
    );
  }

  return (
    <div>
      <div className="relative grid grid-cols-2 rounded-full bg-muted p-1">
        {(["signin", "signup"] as Mode[]).map((m) => (
          <button key={m} onClick={() => { setMode(m); setError(null); }} className={cn("relative z-10 h-9 rounded-full text-sm font-medium transition-colors", mode === m ? "text-foreground" : "text-muted-foreground")}>
            {mode === m ? <motion.span layoutId="auth-tab" className="absolute inset-0 -z-10 rounded-full bg-background shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 38 }} /> : null}
            {m === "signin" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <div className="space-y-2">
          <label htmlFor="email" className="text-sm font-medium">Email</label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.com" className="h-11" />
        </div>
        <div className="space-y-2">
          <label htmlFor="password" className="text-sm font-medium">Password</label>
          <Input id="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "signup" ? "At least 8 characters" : "Your password"} className="h-11" />
        </div>
        <AnimatePresence>
          {error ? (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="text-sm text-destructive" role="alert">
              {error}
            </motion.p>
          ) : null}
        </AnimatePresence>
        <Button type="submit" disabled={!!busy} className="h-11 w-full rounded-xl text-[15px]">
          {busy === "password" ? <Loader2 className="animate-spin" /> : null}
          {mode === "signup" ? "Create free account" : "Sign in"}
          {!busy ? <ArrowRight /> : null}
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" onClick={magicLink} disabled={!!busy} className="h-11 w-full rounded-xl">
        {busy === "link" ? <Loader2 className="animate-spin" /> : <Mail />} Email me a sign-in link
      </Button>
      {mode === "signup" ? <p className="mt-5 text-center text-xs text-muted-foreground">Anything you created as a guest is saved to your new account.</p> : null}
      <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
        By {mode === "signup" ? "creating an account" : "continuing"}, you agree to our{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}
