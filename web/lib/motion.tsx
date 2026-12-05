"use client";

// Shared one-shot motion. Keyframes live in app/motion.css; these components only flip
// `data-shown` once, so nothing loops and nothing is measured per frame except CountUp.
import { createElement, useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type RefObject } from "react";

import { gbp } from "./scenario";

const REDUCE = "(prefers-reduced-motion: reduce)";
type Tag = "div" | "section" | "p" | "span" | "ol" | "ul" | "li";
type Props = HTMLAttributes<HTMLElement> & { as?: Tag };

export function usePrefersReduced(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.(REDUCE);
    if (!mq) return;
    setReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

/** True once the element has entered the viewport; never flips back. */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    if (typeof IntersectionObserver === "undefined") return setSeen(true);
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
    }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, seen]);
  return seen;
}

function useShown() {
  const ref = useRef<HTMLElement>(null);
  const reduced = usePrefersReduced();
  return [ref, useInView(ref) || reduced] as const;
}

/** Fades and rises once when it first enters the viewport. */
export function Reveal({ as = "div", delay, className = "", style, ...rest }: Props & { delay?: number }) {
  const [ref, shown] = useShown();
  const s = delay ? ({ ...style, "--reveal-delay": `${delay}ms` } as CSSProperties) : style;
  return createElement(as, { ...rest, ref, style: s, className: `m-reveal ${className}`, "data-shown": shown || undefined });
}

/** Parent that releases its StaggerItems together; each waits --stagger-index steps. */
export function Stagger({ as = "div", className = "", ...rest }: Props) {
  const [ref, shown] = useShown();
  return createElement(as, { ...rest, ref, className: `m-stagger ${className}`, "data-shown": shown || undefined });
}

export function StaggerItem({ as = "div", index, className = "", style, ...rest }: Props & { index: number }) {
  return createElement(as, { ...rest, className: `m-stagger-item ${className}`, style: { ...style, "--stagger-index": index } as CSSProperties });
}

/** Counts up to `pence` once (formatted like gbp()); screen readers get only the final figure. */
export function CountUp({ pence, duration = 900, className = "" }: { pence: number; duration?: number; className?: string }) {
  const [ref, shown] = useShown();
  const reduced = usePrefersReduced();
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!shown) return;
    if (reduced) return setValue(pence);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      setValue(k === 1 ? pence : Math.round(pence * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, reduced, pence, duration]);
  return (
    <span ref={ref} className={`num ${className}`}>
      <span aria-hidden="true">{gbp(value)}</span>
      <span className="sr-only">{gbp(pence)}</span>
    </span>
  );
}

/** Class names for one-shot SVG and dot effects. `draw-in` needs pathLength={1} on the path. */
export const motion = { drawIn: "draw-in", pulseOnce: "pulse-once" } as const;
