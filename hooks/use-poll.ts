"use client";

import { useEffect, useRef } from "react";

/** Calls fn immediately and then every `ms` while `active` is true. Backs off when the tab is hidden. */
export function usePoll(fn: () => Promise<unknown> | void, ms: number, active: boolean) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        await ref.current();
      } finally {
        if (!stopped) timer = setTimeout(tick, document.hidden ? ms * 3 : ms);
      }
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ms, active]);
}
