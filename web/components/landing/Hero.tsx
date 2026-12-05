import Link from "next/link";
import RunReplay from "./RunReplay";
import type { ReplayStep } from "./replaySteps";

export default function Hero({ steps, ask }: { steps: ReplayStep[]; ask: string }) {
  return (
    <section className="grid items-center gap-10 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:py-24">
      <div className="min-w-0">
        <p className="pill pending mb-5">For accountants and their clients</p>
        <h1 className="display-title text-4xl text-ink sm:text-5xl lg:text-6xl">Every figure checked before your client says yes.</h1>
        <p className="mt-5 max-w-xl text-body-lg text-muted">
          Maya runs a coffee roastery. She forwards a big supplier deal and asks &ldquo;{ask}&rdquo; The agent reads her bank,
          bills, price lists and emails, checks each number against the books, stops a fake bank-details email, and drafts a
          reply. Fiona, her accountant, reads it and decides.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/" className="btn-light min-h-11 px-5 text-body">Open the review desk</Link>
          <a href="https://t.me/larkhall_fiona_bot" target="_blank" rel="noopener noreferrer" className="btn-ghost min-h-11 px-5 text-body">
            Try it on Telegram
          </a>
        </div>
      </div>
      <RunReplay steps={steps} />
    </section>
  );
}
