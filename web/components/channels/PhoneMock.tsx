"use client";

import { useState } from "react";

// A phone frame replaying one real exchange with the bot. The reply text is built from
// deal.json the same way n8n builds it. Bubbles rise in one after another; under reduced
// motion the global rule turns the animation off and everything shows at once.
const rise = "rise-in [animation-duration:300ms]";

function Bubble({ from, delay, children }: { from: "maya" | "bot"; delay: number; children: React.ReactNode }) {
  const mine = from === "maya";
  return (
    <div className={`${rise} max-w-[88%] rounded-[12px] px-3 py-2 text-[13px] leading-snug whitespace-pre-line break-words ${
      mine ? "self-end rounded-br-[4px] bg-[#2b5278] text-white" : "self-start rounded-bl-[4px] bg-[#1d2733] text-ink"}`}
      style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export default function PhoneMock({ ask, reply }: { ask: string; reply: string }) {
  const [run, setRun] = useState(0);
  return (
    <figure className="flex w-full max-w-[300px] flex-col items-center gap-2">
      <div className="w-full rounded-[28px] border border-line bg-[#06080a] p-2.5">
        <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-[#1d2229]" aria-hidden="true" />
        <div className="overflow-hidden rounded-[18px] bg-[#0e1621]">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <span className="avatar h-7! w-7! rounded-full!" aria-hidden="true">F</span>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold">Fiona agent</div>
              <div className="text-[11px] text-muted">bot</div>
            </div>
          </div>
          <div key={run} className="flex min-h-[340px] flex-col gap-2 p-3">
            <Bubble from="maya" delay={200}>{ask}</Bubble>
            <Bubble from="bot" delay={600}>{reply}</Bubble>
          </div>
        </div>
      </div>
      <figcaption className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted">
        The reply n8n sends, built from the checked deal
        <button type="button" className="min-h-6 rounded-[6px] px-2 text-[12px] text-muted underline underline-offset-4 hover:text-ink" onClick={() => setRun((r) => r + 1)}>Replay</button>
      </figcaption>
    </figure>
  );
}
