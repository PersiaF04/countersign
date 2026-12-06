"use client";

// Shared one-shot motion. Keyframes live in app/motion.css; these components only flip
// `data-shown` once, so nothing loops and nothing is measured per frame except CountUp.
import { AnimatePresence, MotionConfig, animate, motion as m, useReducedMotion, type HTMLMotionProps } from "motion/react";
import { createElement, useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from "react";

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

// The desk's one easing (--ease in globals.css) and its short duration, for `motion` components.
const EASE = [0.2, 0.7, 0.2, 1] as const;
type MTag = "main" | "section" | "article" | "div" | "ul" | "li";
type MProps = Omit<HTMLMotionProps<"div">, "ref"> & { as?: MTag };
const tag = (as: MTag) => m[as] as typeof m.div;

/** Releases its CascadeItems (at any depth) 50 ms apart on mount, 200 ms each. Off under reduced motion. */
export function Cascade({ as = "div", ...rest }: MProps) {
  const C = tag(as);
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.2, ease: EASE }}>
      <C initial="hidden" animate="shown" variants={{ shown: { transition: { staggerChildren: 0.05 } } }} {...rest} />
    </MotionConfig>
  );
}

const item = { hidden: { opacity: 0, y: 8 }, shown: { opacity: 1, y: 0 } };
export function CascadeItem({ as = "div", className = "", ...rest }: MProps) {
  const C = tag(as);
  return <C variants={item} className={`m-cascade ${className}`} {...rest} />;
}

/** A £ total that eases up from zero once (200 ms). The server and screen readers get the final figure. */
export function Tally({ pence, className = "" }: { pence: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const run = animate(0, pence, { duration: 0.2, ease: EASE, onUpdate: (v) => { el.textContent = gbp(Math.round(v)); } });
    return () => run.stop();
  }, [pence, reduced]);
  return (
    <span className={`num ${className}`}>
      <span ref={ref} aria-hidden="true">{gbp(pence)}</span>
      <span className="sr-only">{gbp(pence)}</span>
    </span>
  );
}

/** Cross-fades (200 ms) whenever `k` changes, old and new stacked in one grid cell: skeleton → content. */
export function Crossfade({ k, children }: { k: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <div className="grid">
      <AnimatePresence initial={false}>
        <m.div key={k} className="col-start-1 row-start-1 min-w-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2, ease: EASE }}>{children}</m.div>
      </AnimatePresence>
    </div>
  );
}

/** Toast entrance: rises on a spring (position only, bounce 0 so text never overshoots), fades on the desk easing. */
export const toastMotion = (reduced: boolean | null) => reduced ? {} : {
  layout: true,
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0, transition: { y: { type: "spring", visualDuration: 0.25, bounce: 0 }, opacity: { duration: 0.2, ease: EASE } } },
  exit: { opacity: 0, y: 8, transition: { duration: 0.15, ease: EASE } },
} as const;

/** Class names for one-shot SVG and dot effects. `draw-in` needs pathLength={1} on the path. */
export const motion = { drawIn: "draw-in", pulseOnce: "pulse-once" } as const;
