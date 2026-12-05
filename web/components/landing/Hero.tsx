import Link from "next/link";
import RunReplay from "./RunReplay";
import type { ReplayStep } from "./replaySteps";

export default function Hero({ steps, ask }: { steps: ReplayStep[]; ask: string }) {
  return (
    <section className="grid items-center gap-10 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:py-24">
      <div className="min-w-0">
        <p className="pill pending mb-4">Countersign, for accounting firms</p>
        <h1 className="display-title text-4xl text-ink sm:text-5xl lg:text-6xl">Every figure checked before your client says yes.</h1>
        <p className="mt-4 max-w-xl text-body-lg text-muted">
          Your clients ask on WhatsApp. Countersign checks the books, drafts the answer, and waits for your signature.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/desk" className="btn-light min-h-11 px-4 text-sm">Open the review desk</Link>
          <a href="#flow" className="btn-ghost min-h-11 px-4 text-sm">See how a case flows</a>
        </div>
      </div>
      <figure className="min-w-0">
        <figcaption className="mb-3">
          <span className="block text-caption font-medium uppercase tracking-wide text-muted">A real case: a coffee roaster&rsquo;s supplier deal</span>
          <span className="mt-1 block text-body text-muted">The owner forwarded a big wholesale offer and asked &ldquo;{ask}&rdquo;</span>
        </figcaption>
        <RunReplay steps={steps} />
      </figure>
    </section>
  );
}
