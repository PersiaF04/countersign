import type { Figure } from "../../lib/deal";
import Section from "./Section";
import SourceChip from "./SourceChip";
import { Reveal } from "./motion";

/** One figure from a draft reply, and the exact place in the client's files it was read from. */
export default function SourceProof({ figure }: { figure: Figure }) {
  const src = figure.sources[0];
  return (
    <Section id="sources" eyebrow="Every figure has a source" title="Every number in a draft points to the row it came from."
      lede="The model writes the words. The sums are done in code, and a checker blocks any draft whose figures don't match the books.">
      <div className="grid gap-6 md:grid-cols-2 md:items-center">
        <Reveal className="card min-w-0 bg-paper">
          <p className="text-caption text-muted">Draft reply, waiting for you</p>
          <p className="mt-3 text-body-lg text-ink">
            {figure.label}: <mark className="num rounded-[3px] bg-green-soft px-1 text-green">{figure.display}</mark>.
          </p>
          <p className="mt-3"><SourceChip source={src} more={figure.sources.length - 1} /></p>
        </Reveal>
        <Reveal className="min-w-0" delay={150}>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 font-mono text-mono">
            <dt className="text-muted">file</dt><dd className="break-all text-ink">{src.file}</dd>
            {src.row !== undefined && <><dt className="text-muted">row</dt><dd className="text-ink">{src.row}</dd></>}
            {src.excerpt && <><dt className="text-muted">reads</dt><dd className="text-ink">{src.excerpt}</dd></>}
            {figure.how && <><dt className="text-muted">how</dt><dd className="text-muted">{figure.how}</dd></>}
          </dl>
        </Reveal>
      </div>
    </Section>
  );
}
