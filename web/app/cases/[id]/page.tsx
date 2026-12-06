// One case, whatever its kind, through the generic CaseView. Unknown ids get the labelled not-found below.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import CaseView from "../../../components/CaseView";
import { CaseVisit } from "../../../components/OnboardingChecklist";
import Workspace from "../../../components/Workspace";
import { CASES, caseById } from "../../../lib/cases";

type Props = { params: Promise<{ id: string }> };

export const generateStaticParams = () => CASES.map((c) => ({ id: c.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = caseById((await params).id);
  return { title: c ? `${c.client.name} · ${c.title}` : "Case not found · Countersign" };
}

export default async function CasePage({ params }: Props) {
  const c = caseById((await params).id);
  if (!c) notFound();
  return (
    <Workspace>
      <CaseView c={c} />
      <CaseVisit />
    </Workspace>
  );
}
