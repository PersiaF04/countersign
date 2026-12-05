import type { Metadata } from "next";
import dealJson from "../../public/data/deal.json";
import hughesJson from "../../public/data/hughes.json";
import type { Deal } from "../../lib/deal";
import Hero from "../../components/landing/Hero";
import HowItWorks from "../../components/landing/HowItWorks";
import SameEngine, { type ClientCase } from "../../components/landing/SameEngine";
import WhereItRuns from "../../components/landing/WhereItRuns";
import { replaySteps } from "../../components/landing/replaySteps";
import "../../components/landing/landing.css";

export const metadata: Metadata = {
  title: "Larkhall deal check: every figure checked",
  description: "An agent that checks a client's deal against their own books, and an accountant who signs it off.",
};

const figure = (d: Pick<Deal, "figures">, id: string) => {
  const f = d.figures.find((x) => x.id === id);
  return { label: f?.label ?? id, pence: f?.pence ?? 0 };
};

export default function ProductPage() {
  const deal = dealJson as unknown as Deal;
  const hughes = hughesJson as unknown as Deal & { name: string };
  const ask = deal.trigger?.chat_line.replace(/\s*\p{Extended_Pictographic}/gu, "") ?? "";
  const cases: ClientCase[] = [
    { name: "Larkhall Coffee Roasters", trade: "Coffee roaster", ask,
      caught: { title: deal.alerts[0].title, pence: deal.alerts[0].amount?.pence ?? 0 },
      found: figure(deal, "cash.low.with_deal"), answer: deal.verdict.headline ?? "" },
    { name: hughes.name, trade: "CIS subcontractor", ask: hughes.trigger?.chat_line ?? "",
      caught: { title: hughes.alerts[0].title, pence: hughes.alerts[0].amount?.pence ?? 0 },
      found: figure(hughes, "income.thameside_only"), answer: hughes.verdict.headline ?? "" },
  ];
  return (
    <main className="min-h-screen overflow-x-clip">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Hero steps={replaySteps(deal)} ask={ask} />
        <HowItWorks ask={ask} />
        <SameEngine cases={cases} />
        <WhereItRuns />
      </div>
      <footer className="mt-8 border-t border-line">
        <p className="mx-auto max-w-6xl px-5 py-8 text-xs text-muted sm:px-8">
          Synthetic data from the Keane &amp; Keith pack (CC BY 4.0), Alfrd hackathon
        </p>
      </footer>
    </main>
  );
}
