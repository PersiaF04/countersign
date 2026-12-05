import { Reveal } from "./motion";

/** Maya's message: typing dots, then her bubble. */
function Message({ ask }: { ask: string }) {
  return (
    <div className="flex h-full flex-col justify-end gap-2" aria-hidden>
      <span className="lp-dots flex w-12 gap-1 rounded-[10px] bg-ground px-3 py-2">
        <i /><i /><i />
      </span>
      <span className="lp-pop max-w-[90%] self-start rounded-[10px] bg-green-soft px-3 py-2 text-[13px] text-ink">{ask}</span>
    </div>
  );
}

/** Ledger rows with a scan line; one row turns red. */
function Ledger() {
  return (
    <svg viewBox="0 0 160 96" className="h-full w-full" aria-hidden>
      {[12, 32, 52, 72].map((y, i) => (
        <g key={y}>
          <rect x="8" y={y} width={i === 2 ? 96 : 112} height="8" rx="2" fill={i === 2 ? "rgba(229,72,58,0.55)" : "rgba(242,245,247,0.14)"} className={i === 2 ? "lp-blink" : ""} />
          <path d={i === 2 ? `M134 ${y} l8 8 m0 -8 l-8 8` : `M132 ${y + 4} l4 4 l8 -8`} fill="none" stroke={i === 2 ? "#ff8e80" : "#4fd1a5"} strokeWidth="2" pathLength={1} className="lp-tick" style={{ animationDelay: `${i * 0.5}s` }} />
        </g>
      ))}
      <rect x="4" width="152" height="2" fill="#f2b705" className="lp-scan" />
    </svg>
  );
}

/** Fiona's sign-off: a tick draws in a circle. */
function Approve() {
  return (
    <svg viewBox="0 0 160 96" className="h-full w-full" aria-hidden>
      <circle cx="80" cy="48" r="30" fill="none" stroke="rgba(242,245,247,0.14)" strokeWidth="3" />
      <circle cx="80" cy="48" r="30" fill="none" stroke="#4fd1a5" strokeWidth="3" pathLength={1} className="lp-draw" transform="rotate(-90 80 48)" />
      <path d="M66 49 l9 9 l19 -20" fill="none" stroke="#4fd1a5" strokeWidth="4" strokeLinecap="round" pathLength={1} className="lp-draw lp-late" />
    </svg>
  );
}

export default function HowItWorks({ ask }: { ask: string }) {
  const panels = [
    { n: "1", title: "Maya messages", art: <Message ask={ask} />,
      body: "She forwards the supplier's email and asks one question. No forms, no upload screen." },
    { n: "2", title: "The agent checks the books", art: <Ledger />,
      body: "It reads her bank lines, bills, price lists and emails, works out her cash with and without the deal, and holds any payment that looks wrong." },
    { n: "3", title: "Fiona approves", art: <Approve />,
      body: "Fiona sees the answer and where every figure came from. Nothing reaches Maya until Fiona approves, edits or holds it." },
  ];
  return (
    <section aria-labelledby="how" className="py-16">
      <h2 id="how" className="display-title text-3xl text-ink sm:text-4xl">How it works</h2>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {panels.map((p, i) => (
          <Reveal key={p.n} delay={i * 120} className="card bg-paper">
            <div className="h-28 overflow-hidden">{p.art}</div>
            <h3 className="card-title mt-4"><span className="num mr-2 text-amber">{p.n}</span>{p.title}</h3>
            <p className="mt-2 text-sm text-muted">{p.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
