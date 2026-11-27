"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/components/app/me-provider";

/** Client-side guard for account pages. Data APIs enforce ownership server-side regardless. */
export function useRequireUser() {
  const { me, loading } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const isUser = me?.viewer.kind === "user";
  useEffect(() => {
    if (!loading && me && !isUser) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, me, isUser, router, pathname]);
  return { ready: !loading && isUser, me };
}
