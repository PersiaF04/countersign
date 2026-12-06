import Link from "next/link";
import { SAMPLE_DATA_LABEL, SAMPLE_FIRM_HREF } from "../../lib/firm";
import RunReplay from "./RunReplay";
import type { ReplayStep } from "./replaySteps";

export default function Hero({ steps, ask }: { steps: ReplayStep[]; ask: string }) {
  return (
    <section className="grid items-center gap-10 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-start">
      <div className="min-w-0 md:sticky md:top-16">
        <p className="lp-enter mb-4 text-caption font-medium uppercase tracking-wide text-amber" style={{ "--i": 0 } as React.CSSProperties}>Countersign, for accounting firms</p>
        <h1 style={{ "--i": 1 } as React.CSSProperties} className="lp-enter display-title text-4xl text-ink sm:text-5xl lg:text-6xl">Every figure checked before your client says yes.</h1>
        <p className="lp-enter mt-4 max-w-xl text-body-lg text-muted" style={{ "--i": 2 } as React.CSSProperties}>
          Your clients ask on WhatsApp. Countersign checks the books, drafts the answer, and waits for your signature.
        </p>
        <div className="lp-enter mt-8 flex flex-wrap gap-3" style={{ "--i": 3 } as React.CSSProperties}>
          <Link href={SAMPLE_FIRM_HREF} className="btn-light min-h-11 px-4 text-sm">Try the sample firm</Link>
          <a href="#flow" className="btn-ghost min-h-11 px-4 text-sm">See how a case flows</a>
        </div>
      </div>
      <figure className="lp-enter min-w-0" style={{ "--i": 4 } as React.CSSProperties}>
        <figcaption className="mb-3">
          <span className="inline-flex flex-wrap items-center gap-2 text-caption font-medium uppercase tracking-wide text-muted">
            Sample case: a coffee roaster&rsquo;s supplier deal
            <span className="pill pending normal-case tracking-normal">{SAMPLE_DATA_LABEL}</span>
          </span>
          <span className="mt-1 block text-body text-muted">The owner forwarded a big wholesale offer and asked &ldquo;{ask}&rdquo;</span>
        </figcaption>
        <RunReplay steps={steps} />
      </figure>
    </section>
  );
}
