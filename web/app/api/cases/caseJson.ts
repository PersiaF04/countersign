import type { Case } from "../../../lib/cases";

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
  question: c.question?.text ?? c.ask.text,
  alerts: c.alerts.map((a) => ({ title: a.title, amount_pence: a.amount?.pence ?? null })),
  url: `${base}/cases/${c.id}`,
});
