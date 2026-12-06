import type { Metadata } from "next";
import dealJson from "../public/data/deal.json";
import type { Alert, Deal, Figure } from "../lib/deal";
import Hero from "../components/landing/Hero";
import hughesJson from "../public/data/hughes.json";
import CaseFlow from "../components/landing/CaseFlow";
import Catches, { type Catch } from "../components/landing/Catches";
import SourceProof from "../components/landing/SourceProof";
import Navbar from "../components/landing/Navbar";
import Footer from "../components/landing/Footer";
import { replaySteps } from "../components/landing/replaySteps";
import "../components/landing/landing.css";

export const metadata: Metadata = {
  title: "Countersign: every figure checked before your client says yes",
  description: "A review desk for accounting firms. Countersign checks each client question against the books, drafts the answer, and waits for the accountant's signature.",
};

type Inbox = { imported: unknown[]; needs_person: unknown[] };
type Flag = { id: string; title: string; amount?: Figure };

/** Strip sample client/supplier names so landing proof shows neutral paths. */
const neutralFile = (file: string) =>
  file.replace(/^clients\/[^/]+\//, "").replace(/bluebell/gi, "supplier");

const neutralAmount = (f: Figure): Figure => ({
  ...f,
  sources: f.sources.map((s) => ({ ...s, file: neutralFile(s.file) })),
});

/** The three catches, read from the case data; any that's missing is left out rather than invented. */
function catches(deal: Deal): Catch[] {
  const phish = deal.alerts.find((a) => a.id === "phish.bluebell");
  const cis = (hughesJson as unknown as { alerts: Alert[] }).alerts.find((a) => a.id === "cis.wrong_verification");
  const vat = (deal.flags as Flag[] | undefined)?.find((f) => f.id === "vat.refund_overstated");
  return [
    phish?.amount && { kind: "Fake supplier bank change", client: "Coffee roaster", title: "Possible fake supplier email: bank details 'changed'", amount: neutralAmount(phish.amount), held: true },
    cis?.amount && { kind: "CIS over-deducted", client: "Builder", title: "Contractor deducting CIS at 30% under the wrong verification number", amount: neutralAmount(cis.amount) },
    vat?.amount && { kind: "VAT refund overstated", client: "Coffee roaster", title: vat.title, amount: neutralAmount(vat.amount) },
  ].filter((c): c is Catch => Boolean(c));
}

export default function ProductPage() {
  const deal = dealJson as unknown as Deal & { inbox?: Inbox };
  const rawSourced = deal.figures.find((f) => f.id === "bank.close_30nov");
  const sourced = rawSourced && {
    ...rawSourced,
    how: "Last row of the November bank statement",
    sources: rawSourced.sources.map((s) => ({ ...s, file: neutralFile(s.file) })),
  };
  const ask = deal.trigger?.chat_line.replace(/\s*\p{Extended_Pictographic}/gu, "") ?? "";
  const files = (deal.inbox?.imported.length ?? 0) + (deal.inbox?.needs_person.length ?? 0);
  const links = [
    { id: "flow", label: "How it works" },
    { id: "catches", label: "What it catches" },
    ...(sourced ? [{ id: "sources", label: "Sources" }] : []),
  ];
  return (
    <>
    <Navbar links={links} />
    <main id="top" className="min-h-screen overflow-x-clip pt-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <Hero steps={replaySteps(deal)} ask={ask} />
        <CaseFlow ask={ask} files={files} />
        <Catches items={catches(deal)} />
        {sourced && <SourceProof figure={sourced} />}
      </div>
    </main>
    <Footer links={links} />
    </>
  );
}
