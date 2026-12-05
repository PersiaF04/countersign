import type { Metadata } from "next";
import dealJson from "../../public/data/deal.json";
import type { Deal } from "../../lib/deal";
import Hero from "../../components/landing/Hero";
import CaseFlow from "../../components/landing/CaseFlow";
import { replaySteps } from "../../components/landing/replaySteps";
import "../../components/landing/landing.css";

export const metadata: Metadata = {
  title: "Countersign: every figure checked before your client says yes",
  description: "A review desk for accounting firms. Countersign checks each client question against the books, drafts the answer, and waits for the accountant's signature.",
};

type Inbox = { imported: unknown[]; needs_person: unknown[] };

export default function ProductPage() {
  const deal = dealJson as unknown as Deal & { inbox?: Inbox };
  const ask = deal.trigger?.chat_line.replace(/\s*\p{Extended_Pictographic}/gu, "") ?? "";
  const files = (deal.inbox?.imported.length ?? 0) + (deal.inbox?.needs_person.length ?? 0);
  return (
    <main className="min-h-screen overflow-x-clip">
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <Hero steps={replaySteps(deal)} ask={ask} />
        <CaseFlow ask={ask} files={files} />
      </div>
    </main>
  );
}
