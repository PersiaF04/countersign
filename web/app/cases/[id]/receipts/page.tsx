// /cases/<id>/receipts: the Receipts tab as its own URL, so a deep link renders rows on first paint
// instead of arriving on the deal view and swapping tabs after hydration (a real layout shift).
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import CaseView from "../../../../components/CaseView";
import { CaseVisit } from "../../../../components/OnboardingChecklist";
import Workspace from "../../../../components/Workspace";
import { CASES, caseById } from "../../../../lib/cases";
import { receiptsData } from "./data";

type Props = { params: Promise<{ id: string }> };

export const generateStaticParams = () => CASES.filter((c) => c.kind === "receipts-chase").map((c) => ({ id: c.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = caseById((await params).id);
  return { title: c ? `${c.client.name} · Receipts · Countersign` : "Case not found · Countersign" };
}

export default async function CaseReceiptsPage({ params }: Props) {
  const c = caseById((await params).id);
  const r = c ? receiptsData(c.client.id) : null;
  if (!c || !r) notFound();
  return (
    <Workspace>
      <CaseView c={c} initialTab="receipts" receiptsData={r} />
      <CaseVisit caseId={c.id} />
    </Workspace>
  );
}
