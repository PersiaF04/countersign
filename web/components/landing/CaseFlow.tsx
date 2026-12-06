import Section from "./Section";
import { Reveal } from "./motion";

/** How a case moves: the client asks, the agent checks, the accountant countersigns. */
export default function CaseFlow({ ask, files }: { ask: string; files: number }) {
  return (
    <Section id="flow" eyebrow="How a case flows" title="Your client asks. The agent checks. You sign."
      lede="Nothing reaches the client until someone at the firm has read it and put their name to it.">
      <ol className="grid gap-8 md:grid-cols-3 md:gap-6">
        <li className="lp-step min-w-0 border-t-2 border-line pt-4">
          <Reveal>
            <p className="text-caption text-muted">1 · The client asks</p>
            <p className="mt-3 max-w-[18rem] rounded-[var(--radius-card)] rounded-bl-[4px] bg-green-soft px-3 py-2 text-body text-ink">&ldquo;{ask}&rdquo;</p>
            <p className="mt-3 text-body text-muted">A message or voice note on WhatsApp or Telegram, often with an email forwarded.</p>
          </Reveal>
        </li>
        <li className="lp-step min-w-0 border-t-2 border-line pt-4" style={{ "--bar": "var(--color-amber)" } as React.CSSProperties}>
          <Reveal delay={120}>
            <p className="text-caption text-muted">2 · The agent checks the books</p>
            <ul className="mt-3 space-y-1 text-body text-ink">
              <li><span className="num">{files}</span> files read: bank, bills, price lists, emails</li>
              <li>Every sum done in code, not by the model</li>
              <li>Bank-detail changes and odd senders held</li>
            </ul>
            <p className="mt-3 text-body text-muted">It drafts a reply where every figure points back to a file and row.</p>
          </Reveal>
        </li>
        <li className="lp-step min-w-0 border-t-2 border-line pt-4" style={{ "--bar": "var(--color-green)" } as React.CSSProperties}>
          <Reveal delay={240}>
            <p className="text-caption text-muted">3 · You countersign</p>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-body text-ink">
              <span className="pill pending">waiting for you</span>
              <span aria-hidden className="text-muted">→</span>
              <span className="pill ok">sent</span>
            </p>
            <p className="mt-3 text-body text-muted">Edit the draft, ask for more, or sign and send. The decision stays with the accountant.</p>
          </Reveal>
        </li>
      </ol>
    </Section>
  );
}
