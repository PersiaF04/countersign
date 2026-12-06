import fs from "node:fs";
import path from "node:path";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import ClientView from "../../../components/ClientView";
import type { TaxPotData } from "../../../components/TaxPot";
import { CASES, casesFor } from "../../../lib/cases";
import { byRank, clientCatches } from "../../../lib/catches";
import { FIRM, REVIEWER } from "../../../lib/firm";

type Props = { params: Promise<{ id: string }> };

function loadTaxPot(id: string): TaxPotData | null {
  const file = path.join(process.cwd(), "public", "data", id, "tax_pot.json");
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as TaxPotData;
}

export const dynamicParams = false;
export const generateStaticParams = () => [...new Set(CASES.map((c) => c.client.id))].map((id) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = casesFor((await params).id)[0];
  return { title: `${REVIEWER} · ${FIRM}`, description: c ? `${c.client.contact}'s message view of ${c.client.name}'s checks` : undefined };
}

export const viewport: Viewport = { viewportFit: "cover" };

export default async function ClientPage({ params }: Props) {
  const { id } = await params;
  const cases = casesFor(id);
  if (!cases.length) notFound();
  return <ClientView cases={cases} taxPot={loadTaxPot(id)} catches={clientCatches(cases).sort(byRank)} />;
}
