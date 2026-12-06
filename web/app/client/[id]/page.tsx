import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import ClientView from "../../../components/ClientView";
import type { TaxPotData } from "../../../components/TaxPot";
import { CASES, casesFor } from "../../../lib/cases";
import { byRank, clientCatches } from "../../../lib/catches";
import { clientDataUrl, fetchEngineCatches } from "../../../lib/clientData";
import { FIRM, REVIEWER } from "../../../lib/firm";

type Props = { params: Promise<{ id: string }> };

// Engine output is fetched per request from the signed-in /api/clients route (#496), not the bundled public copy:
// a firm's output stays behind auth and an engine rerun shows without a rebuild. The session cookie is forwarded.
async function engineFetch() {
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const cookie = h.get("cookie") ?? "";
  return ((input: RequestInfo | URL, init?: RequestInit) =>
    fetch(`${base}${input}`, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), cookie } })) as typeof fetch;
}

async function loadTaxPot(id: string, get: typeof fetch): Promise<TaxPotData | null> {
  const r = await get(clientDataUrl(id, "tax-pot"), { cache: "no-store" });
  if (r.status === 404 || r.status === 401) return null; // not written yet, or a client link with no staff session
  if (!r.ok) throw new Error(`tax-pot for ${id}: ${r.status}`);
  return r.json() as Promise<TaxPotData>;
}

// A client opening their signed link has no staff session (401): they see the case's own alerts, not the engine's.
const noSession = (e: unknown) => e instanceof Error && /: 401$/.test(e.message);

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
  const get = await engineFetch();
  const [engine, taxPot] = await Promise.all([
    fetchEngineCatches([id], get).catch((e) => { if (noSession(e)) return {}; throw e; }),
    loadTaxPot(id, get)]);
  return <ClientView cases={cases} taxPot={taxPot} catches={clientCatches(cases, engine).sort(byRank)} />;
}
