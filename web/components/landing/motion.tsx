"use client";

import { useEffect, useRef, useState } from "react";

export const reducedMotion = () =>
  typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True once the element has scrolled into view; stays true. */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || !("IntersectionObserver" in window)) return setSeen(true);
    const io = new IntersectionObserver(([e]) => {
      setSeen(e.isIntersecting);
      if (e.isIntersecting) io.disconnect();
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** Fades its children up the first time they scroll into view. Visible without JS. */
export function Reveal({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className={`lp-reveal ${className}`} data-hidden={seen === false || undefined} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

const gbp = (p: number) => (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Shows the final pence figure with a short fade — never intermediate values: a figure that
 *  was never true must never render on a product that checks every figure. */
export function CountUp({ pence, className = "" }: { pence: number; ms?: number; className?: string }) {
  return <span className={`num lp-fig ${className}`}>{gbp(pence)}</span>;
}

/** Fades the figure in the first time it scrolls into view. Server HTML, screen readers and reduced motion get the final figure. */
export function CountUpInView({ display }: { pence: number; display: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  return (
    <span ref={ref}>
      <span className="sr-only">{display}</span>
      <span aria-hidden="true" className={seen ? "lp-fig" : undefined}>{display}</span>
    </span>
  );
}
