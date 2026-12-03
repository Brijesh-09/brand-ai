/** Resolve to null if the promise doesn't settle within `ms` (for optional, best-effort steps). */
export function withBudget<T>(p: Promise<T>, ms: number, label: string): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[budget] ${label} skipped after ${ms}ms`);
      resolve(null);
    }, ms);
    timer.unref?.();
  });
  return Promise.race([p.catch((err) => (console.warn(`[budget] ${label} failed`, (err as Error).message), null)), late]).finally(() => clearTimeout(timer));
}
