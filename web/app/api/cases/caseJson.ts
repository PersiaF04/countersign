import { caseStoreFromEnv } from "../../../lib/caseStoreSqlite";
import { CASES, FILE_STORE, casesFrom, type Case } from "../../../lib/cases";
import { firm } from "../../../lib/firm";

let cached: [string, Case[]] | undefined;
/** With COUNTERSIGN_DB set the API reads cases through the SQLite CaseStore (#339), once per process; unset, the bundled files. */
export function serverCases(): Case[] {
  const db = process.env.COUNTERSIGN_DB;
  if (!db) return CASES;
  if (cached?.[0] !== db) cached = [db, casesFrom(caseStoreFromEnv(FILE_STORE, firm.id, db))];
  return cached[1];
}

// Absolute links for n8n: NEXT_PUBLIC_SITE_URL when set, else the origin the request came in on.
export const siteBase = (req: Request) => (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");

export const caseJson = (c: Case, base: string) => ({
  id: c.id,
  kind: c.kind,
  client: { id: c.client.id, name: c.client.name, contact: c.client.contact },
  title: c.title ?? c.ask.text,
  status: c.status,
  due: c.due ?? null,
  atRisk_pence: c.atRisk,
  headline: c.verdict.headline,
  // question is "we asked the client something and are waiting" — never fall back to the ask, that's the client's own message.
  question: c.question?.text ?? null,
  alerts: c.alerts.map((a) => ({ title: a.title, amount_pence: a.amount?.pence ?? null })),
  url: `${base}/cases/${c.id}`,
});
