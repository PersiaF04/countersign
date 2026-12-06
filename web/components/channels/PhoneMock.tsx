"use client";

import { useState } from "react";

// A phone frame replaying one real exchange with the bot. The reply text is built from
// deal.json the same way n8n builds it. Bubbles rise in one after another; under reduced
// motion the global rule turns the animation off and everything shows at once.
const rise = "rise-in";

function Bubble({ from, delay, children }: { from: "client" | "bot"; delay: number; children: React.ReactNode }) {
  const mine = from === "client";
  return (
    <div className={`${rise} max-w-[88%] rounded-[12px] px-3 py-2 text-caption leading-snug whitespace-pre-line break-words ${
      mine ? "self-end rounded-br-[4px] bg-[#2b5278] text-white" : "self-start rounded-bl-[4px] bg-[#1d2733] text-ink"}`}
      style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export default function PhoneMock({ ask, reply, caption = "The reply n8n sends, built from the checked deal" }: { ask: string; reply: string; caption?: string }) {
  const [run, setRun] = useState(0);
  return (
    <figure className="flex w-full max-w-[300px] flex-col items-center gap-2">
      <div className="w-full rounded-[28px] border border-line bg-[#06080a] p-2">
        <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-[#1d2229]" aria-hidden="true" />
        <div className="overflow-hidden rounded-[18px] bg-[#0e1621]">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <span className="avatar h-7! w-7! rounded-full!" aria-hidden="true">R</span>
            <div className="min-w-0">
              <div className="truncate text-caption font-semibold">Review agent</div>
              <div className="text-caption text-muted">bot</div>
            </div>
          </div>
          <div key={run} className="flex min-h-[340px] flex-col gap-2 p-3">
            <Bubble from="client" delay={200}>{ask}</Bubble>
            <Bubble from="bot" delay={1300}>{reply}</Bubble>
          </div>
        </div>
      </div>
      <figcaption className="flex flex-wrap items-center justify-center gap-2 text-caption text-muted">
        {caption}
        <button type="button" className="btn-ghost min-h-7! px-2! text-caption!" onClick={() => setRun((r) => r + 1)}>Replay</button>
      </figcaption>
    </figure>
  );
}
