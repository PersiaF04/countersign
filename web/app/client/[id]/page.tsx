import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import ClientLinkResolve from "../../../components/ClientLinkResolve";
import ClientView from "../../../components/ClientView";
import type { TaxPotData } from "../../../components/TaxPot";
import { guard, sees } from "../../../lib/auth/guard";
import { CASES, casesFor } from "../../../lib/cases";
import { byRank, clientCatches, type EngineCatch } from "../../../lib/catches";
import { loadedFirm, outputDir, readClientFile } from "../../../lib/engineOutput";
import { FIRM, REVIEWER } from "../../../lib/firm";

type Props = { params: Promise<{ id: string }> };

// Engine output is read per request the way the /api/clients route serves it (#496): the session scopes the
// firm, a misconfigured output dir throws, and an anonymous caller or another firm's session gets no engine
// data — a client opening their signed link sees the case's own alerts, never a hold. A bundled public/data
// directory holds only the sample firm's output, which can never mask a real firm's (loadedFirm/outputDir).
async function engineReads(id: string): Promise<{ engine: Record<string, EngineCatch[]>; taxPot: TaxPotData | null }> {
  const h = await headers();
  const who = guard(new Request("http://internal", { headers: { cookie: h.get("cookie") ?? "" } }));
  if (who instanceof Response) return { engine: {}, taxPot: null };
  const f = loadedFirm(who.open);
  if (!sees(who, f.firmId)) return { engine: {}, taxPot: null };
  const out = outputDir(who.open, f);
  if (typeof out !== "string") throw new Error(out.error);
  const catches = readClientFile(f, out, id, "catches");
  const taxPot = readClientFile(f, out, id, "tax-pot");
  return {
    engine: Array.isArray(catches) ? { [id]: catches as EngineCatch[] } : {},
    taxPot: (taxPot ?? null) as TaxPotData | null,
  };
}

// Any client id renders: bundled ids serve their cases; an id only a signed link knows resolves through
// /api/client-reply in the browser (#533), so a real firm's client never hits a 404.
export const dynamicParams = true;
export const generateStaticParams = () => [...new Set(CASES.map((c) => c.client.id))].map((id) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = casesFor((await params).id)[0];
  return { title: `${REVIEWER} · ${FIRM}`, description: c ? `${c.client.contact}'s message view of ${c.client.name}'s checks` : undefined };
}

export const viewport: Viewport = { viewportFit: "cover" };

export default async function ClientPage({ params }: Props) {
  const { id } = await params;
  const cases = casesFor(id);
  if (!cases.length) return <ClientLinkResolve />;
  const { engine, taxPot } = await engineReads(id);
  return <ClientView cases={cases} taxPot={taxPot} catches={clientCatches(cases, engine).sort(byRank)} />;
}
