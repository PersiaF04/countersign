import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import ClientView from "../../../components/ClientView";
import { CASES, casesFor } from "../../../lib/cases";
import { FIRM, REVIEWER } from "../../../lib/firm";

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => [...new Set(CASES.map((c) => c.client.id))].map((id) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = casesFor((await params).id)[0];
  return { title: `${REVIEWER} · ${FIRM}`, description: c ? `${c.client.contact}'s message view of ${c.client.name}'s checks` : undefined };
}

export const viewport: Viewport = { viewportFit: "cover" };

export default async function ClientPage({ params }: Props) {
  const cases = casesFor((await params).id);
  if (!cases.length) notFound();
  return <ClientView cases={cases} />;
}
