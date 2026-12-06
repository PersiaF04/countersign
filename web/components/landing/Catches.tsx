import type { Figure } from "../../lib/deal";
import Section from "./Section";
import SourceChip from "./SourceChip";
import { CountUpInView, Reveal } from "./motion";

export type Catch = { kind: string; client: string; title: string; amount: Figure; held?: boolean };

/** Real catches from the case data: amount, what went wrong, and the file it was found in. */
export default function Catches({ items }: { items: Catch[] }) {
  return (
    <Section id="catches" eyebrow="What it catches" title="The things a busy week lets through."
      lede="Each of these comes from sample case files: a forged email, a contractor's wrong tax rate, a VAT tab with a bad assumption.">
      <ul className="border-t border-line">
        {items.map((c, i) => (
          <li key={c.amount.id} className="lp-row border-b border-line">
            <Reveal delay={i * 100}
              className={`grid gap-x-8 gap-y-2 py-6 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] ${c.held ? "-mx-4 bg-alert-soft px-4" : ""}`}>
              <div className="min-w-0">
                <p className={`num text-3xl sm:text-4xl ${c.held ? "text-alert" : "text-ink"}`}><CountUpInView pence={c.amount.pence} display={c.amount.display} /></p>
                <p className="mt-1 text-caption text-muted">{c.client}</p>
              </div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-body-lg font-medium text-ink">
                  {c.kind}{c.held && <span className="pill held">payment held</span>}
                </p>
                <p className="mt-1 text-body text-muted">{c.title}</p>
                <p className="mt-3"><SourceChip source={c.amount.sources[0]} more={c.amount.sources.length - 1} /></p>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
