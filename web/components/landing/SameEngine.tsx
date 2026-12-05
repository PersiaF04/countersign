import { CountUp, Reveal } from "./motion";

export type ClientCase = {
  name: string;
  trade: string;
  ask: string;
  caught: { title: string; pence: number };
  found: { label: string; pence: number };
  answer: string;
};

function Case({ c }: { c: ClientCase }) {
  return (
    <div className="card h-full bg-paper">
      <p className="text-xs uppercase tracking-wide text-muted">{c.trade}</p>
      <h3 className="card-title mt-1">{c.name}</h3>
      <p className="mt-3 rounded-[10px] bg-green-soft px-3 py-2 text-[13px] text-ink">&ldquo;{c.ask}&rdquo;</p>
      <dl className="mt-4 grid gap-3 text-sm">
        <div className="rounded-[10px] bg-alert-soft p-3">
          <dt className="pill held">caught</dt>
          <dd className="mt-2 text-ink">{c.caught.title}</dd>
          <dd><CountUp pence={c.caught.pence} className="text-xl font-semibold text-alert" /></dd>
        </div>
        <div>
          <dt className="text-muted">{c.found.label}</dt>
          <dd><CountUp pence={c.found.pence} className={`text-lg font-semibold ${c.found.pence < 0 ? "text-alert" : "text-ink"}`} /></dd>
        </div>
        <div>
          <dt className="text-muted">The answer Fiona signs off</dt>
          <dd className="font-medium text-green">{c.answer}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function SameEngine({ cases }: { cases: ClientCase[] }) {
  return (
    <section aria-labelledby="engine" className="py-16">
      <h2 id="engine" className="display-title text-3xl text-ink sm:text-4xl">Same engine, another client</h2>
      <p className="mt-3 max-w-2xl text-muted">
        A coffee roaster weighing a deal and a builder on the Construction Industry Scheme. Different questions, the same
        checks: read the files, match every figure to its source, flag what looks wrong.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {cases.map((c, i) => (
          <Reveal key={c.name} delay={i * 120}><Case c={c} /></Reveal>
        ))}
      </div>
    </section>
  );
}
