// One case, whatever its kind, through the generic CaseView. Unknown ids get the labelled not-found below.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import CaseView from "../../../components/CaseView";
import { CaseVisit } from "../../../components/OnboardingChecklist";
import Workspace from "../../../components/Workspace";
import { CASES, caseById } from "../../../lib/cases";
import { receiptsData } from "./receipts/data";

type Props = { params: Promise<{ id: string }> };

export const generateStaticParams = () => CASES.map((c) => ({ id: c.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = caseById((await params).id);
  return { title: c ? `${c.client.name} · ${c.title}` : "Case not found · Countersign" };
}

export default async function CasePage({ params }: Props) {
  const c = caseById((await params).id);
  if (!c) notFound();
  // The receipts JSON ships in the page data even on the deal view (a deliberate trade: the in-page
  // tab switch and kept-working #receipts links then never drop to the loading skeleton).
  const r = receiptsData(c.client.id);
  return (
    <Workspace>
      <CaseView c={c} receiptsData={r} />
      <CaseVisit caseId={c.id} />
    </Workspace>
  );
}
