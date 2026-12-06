"use client";

import { useEffect, useState } from "react";
import { CountUp, reducedMotion, useInView } from "./motion";
import type { ReplayStep } from "./replaySteps";

const TICK_MS = 750, HOLD_MS = 4000;

/** A looping replay of the agent run: one step finishes per tick; the Bluebell hold flashes red. */
export default function RunReplay({ steps }: { steps: ReplayStep[] }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const [done, setDone] = useState(steps.length);

  useEffect(() => {
    if (!seen || reducedMotion()) return;
    let n = 0;
    setDone(0);
    const t = setInterval(() => {
      n += 1;
      setDone(Math.min(n, steps.length));
      if (n >= steps.length + HOLD_MS / TICK_MS) { n = 0; setDone(0); }
    }, TICK_MS);
    return () => clearInterval(t);
  }, [seen, steps.length]);

  return (
    <div ref={ref} className="card bg-paper" aria-label="Replay of the agent run">
      <div className="flex items-center justify-between gap-2 pb-2">
        <span className="card-title">Agent run</span>
        <span className="pill info">replay</span>
      </div>
      <ol>
        {steps.map((s, i) => {
          const state = i < done ? "done" : i === done ? "running" : "queued";
          const held = s.alert && state === "done";
          return (
            <li key={s.title}
              className={`grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 border-b border-line py-1.5 text-body last:border-b-0 ${state === "queued" ? "opacity-40" : ""} ${held ? "lp-flash bg-alert-soft" : ""}`}>
              <span className="pt-1 text-center" aria-hidden>
                {held ? <b className="text-alert">✕</b> : state === "done" ? <b className="text-green">✓</b>
                  : state === "running" ? <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-line border-t-green" />
                  : <span className="inline-block h-2.5 w-2.5 rounded-pill border border-line" />}
              </span>
              <span className="min-w-0 md:flex md:flex-wrap md:items-baseline md:gap-x-2">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {s.title}{s.alert && <span className={`pill held ${held ? "" : "invisible"}`} aria-hidden={!held}>held</span>}
                </span>
                {/* Rendered from the first frame and hidden until done, so the pane never grows and the hero beside it never shifts. */}
                                  <span aria-hidden={state !== "done"} className={`block break-words text-caption text-muted md:inline ${state === "done" ? "" : "invisible"} ${held ? "font-semibold text-alert" : ""}`}>
                    {s.pence !== undefined && <><CountUp key={state} ms={state === "done" ? 800 : 0} pence={s.pence} className={s.pence < 0 || held ? "text-alert" : "text-ink"} /> · </>}
                    {s.note}
                  </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
