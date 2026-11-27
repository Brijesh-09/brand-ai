"use client";

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createClient } from "@/app/utils/supabase/client";
import { api } from "@/lib/client/api";
import type { Me } from "@/lib/client/types";

type Ctx = { me: Me | null; loading: boolean; refresh: () => Promise<Me | null> };
const MeContext = createContext<Ctx>({ me: null, loading: true, refresh: async () => null });

export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const m = await api<Me>("/api/me");
      setMe(m);
      return m;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<Me>("/api/me")
      .then((m) => !cancelled && setMe(m))
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    let unsub: (() => void) | undefined;
    try {
      const supabase = createClient();
      const { data } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void refresh();
      });
      unsub = () => data.subscription.unsubscribe();
    } catch {
      // Supabase env missing: the setup banner explains it.
    }
    // Re-sync usage and session when the user returns to the tab.
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      unsub?.();
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  return <MeContext value={{ me, loading, refresh }}>{children}</MeContext>;
}

const noopSubscribe = () => () => {};

/**
 * Hydration-safe: components hydrate with the server snapshot (loading, no viewer) even if the
 * request already resolved, then re-render with the real value.
 */
export function useMe(): Ctx {
  const ctx = useContext(MeContext);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return hydrated ? ctx : { me: null, loading: true, refresh: ctx.refresh };
}
