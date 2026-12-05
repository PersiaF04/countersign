import type { Metadata } from "next";
import dealJson from "../../public/data/deal.json";
import type { Deal } from "../../lib/deal";
import Hero from "../../components/landing/Hero";
import HowItWorks from "../../components/landing/HowItWorks";
import { replaySteps } from "../../components/landing/replaySteps";
import "../../components/landing/landing.css";

export const metadata: Metadata = {
  title: "Larkhall deal check: every figure checked",
  description: "An agent that checks a client's deal against their own books, and an accountant who signs it off.",
};

export default function ProductPage() {
  const deal = dealJson as unknown as Deal;
  const ask = deal.trigger?.chat_line.replace(/\s*\p{Extended_Pictographic}/gu, "") ?? "";
  return (
    <main className="min-h-screen overflow-x-clip">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Hero steps={replaySteps(deal)} ask={ask} />
        <HowItWorks ask={ask} />
      </div>
    </main>
  );
}
