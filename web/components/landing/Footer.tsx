import Link from "next/link";
import { FIRM, SAMPLE_FIRM_HREF } from "../../lib/firm";
import { Reveal } from "./motion";
import type { NavLink } from "./Navbar";

const REPO = "https://github.com/PersiaF04/countersign";
const linkCls = "inline-flex min-h-11 items-center text-body text-muted hover:text-ink sm:min-h-9";

/** Quiet landing footer: product, sample firm and docs columns, the data credit and a way back up. */
export default function Footer({ links }: { links: NavLink[] }) {
  const col = (title: string, items: React.ReactNode) => (
    <div className="min-w-0">
      <h2 className="text-caption font-medium uppercase tracking-wide text-muted">{title}</h2>
      <ul className="mt-3">{items}</ul>
    </div>
  );
  return (
    <footer className="border-t border-line">
      <Reveal className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3 sm:px-8">
        {col("Product", links.map((l) => <li key={l.id}><a href={`#${l.id}`} className={linkCls}>{l.label}</a></li>))}
        {col("The sample firm", <>
          <li><Link href={SAMPLE_FIRM_HREF} className={linkCls}>Open the review desk</Link></li>
          <li><Link href="/automations" className={linkCls}>Automations</Link></li>
          <li><Link href="/channels" className={linkCls}>Channels</Link></li>
        </>)}
        {col("Docs", <>
          <li><a href={`${REPO}#readme`} className={linkCls}>README</a></li>
          <li><a href={REPO} className={linkCls}>GitHub</a></li>
          <li><Link href="/security" className={linkCls}>Security &amp; data</Link></li>
          <li><Link href="/pricing" className={linkCls}>Pricing</Link></li>
        </>)}
      </Reveal>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-4 py-6 sm:px-8">
        {/* The sample firm's name is also the data pack's name; it comes from firm.json, not code. */}
        <p data-credit className="text-caption text-muted">
          Sample data: {FIRM} synthetic data, Alfrd,{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" className="underline underline-offset-2 hover:text-ink">CC BY 4.0</a>
        </p>
        <a href="#top" className={linkCls}>Back to top ↑</a>
      </div>
    </footer>
  );
}
