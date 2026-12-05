// Types `full` into `set` a few characters per frame; instant under prefers-reduced-motion.
// Returns a cancel function.
export function typeOn(full: string, set: (s: string) => void, ms = 900): () => void {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !full) {
    set(full);
    return () => {};
  }
  let raf = 0;
  const t0 = performance.now();
  const f = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    set(full.slice(0, Math.ceil(full.length * k)));
    if (k < 1) raf = requestAnimationFrame(f);
  };
  raf = requestAnimationFrame(f);
  return () => { cancelAnimationFrame(raf); set(full); };
}
