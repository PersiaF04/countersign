// Types `full` into `set` a few characters per frame; instant under prefers-reduced-motion.
// Calls `done` when the full text is in.
export function typeOn(full: string, set: (s: string) => void, done: () => void = () => {}, ms = 900): void {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !full) {
    set(full);
    done();
    return;
  }
  const t0 = performance.now();
  const f = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    set(full.slice(0, Math.ceil(full.length * k)));
    if (k < 1) requestAnimationFrame(f);
    else done();
  };
  requestAnimationFrame(f);
}
