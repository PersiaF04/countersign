import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "../../components/landing/Navbar";
import Footer from "../../components/landing/Footer";
import Section from "../../components/landing/Section";
import { Reveal } from "../../components/landing/motion";
import { SAMPLE_FIRM_HREF } from "../../lib/firm";
import "../../components/landing/landing.css";

export const metadata: Metadata = {
  title: "Pricing · Countersign",
  description: "One price per practice: every client, every check, every channel. Try it free on the sample firm.",
};

const links = [
  { id: "price", label: "Price" },
  { id: "covers", label: "What it covers" },
  { id: "plainly", label: "Said plainly" },
];

const COVERS: [string, string][] = [
  ["Checked answers", "Every client question answered against the books, each figure linked to its source line."],
  ["Catches", "Fake supplier bank changes, CIS under the wrong verification, VAT tabs with bad assumptions — flagged before money moves."],
  ["Held payments", "A suspicious run holds the line and says why, with the CSV of held lines to take out of the bank upload."],
  ["The receipts chase", "Missing receipts chased on the client's own channel — Telegram, WhatsApp, email or upload — until they match."],
  ["The whole firm", "Every client and every reviewer on the same price. No seats, no tiers, no per-check metering."],
];

export default function PricingPage() {
  return (
    <>
      <Navbar links={links} />
      <main id="top" className="min-h-screen overflow-x-clip pt-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <Section id="price" eyebrow="Pricing" first title="£50 per practice, per month."
            lede="One price for the whole firm: every client, every check, every channel. Cancel any month; nothing is metered per seat or per send.">
            <Reveal className="flex flex-wrap items-center gap-4">
              <Link href={SAMPLE_FIRM_HREF} className="btn-light primary-action min-h-11!">Try it on the sample firm</Link>
              <p className="text-body text-muted">Keane &amp; Keith is synthetic. No account, no card — open the desk and sign off a checked answer.</p>
            </Reveal>
          </Section>
          <Section id="covers" eyebrow="What it covers" title="Everything in the product, on one line each."
            lede="The price doesn't change with what you use.">
            <ul className="border-t border-line">
              {COVERS.map(([t, d], i) => (
                <li key={t} className="border-b border-line">
                  <Reveal delay={i * 80} className="grid gap-x-8 gap-y-1 py-5 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                    <p className="text-body-lg font-medium text-ink">{t}</p>
                    <p className="text-body text-muted">{d}</p>
                  </Reveal>
                </li>
              ))}
            </ul>
          </Section>
          <Section id="plainly" eyebrow="Said plainly" title="What this is today."
            lede="Countersign is early. The trial is the product running on a synthetic firm, not a demo video.">
            <Reveal>
              <ul className="grid max-w-2xl gap-3 text-body text-muted">
                <li>Connecting your firm's own data is a hosted setup done with you, not a download — the <Link className="underline underline-offset-4 hover:text-ink" href="/security">security &amp; data page</Link> says exactly where everything lives.</li>
                <li>There are no customer logos or testimonials here because there are no customers yet. The sample firm is the honest proof.</li>
                <li>When your firm comes on, the price above is the price — founding practices keep it for as long as they stay.</li>
              </ul>
            </Reveal>
          </Section>
        </div>
      </main>
      <Footer links={links} />
    </>
  );
}
