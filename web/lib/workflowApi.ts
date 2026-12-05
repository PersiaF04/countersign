// Shared workflow API shapes. Kept out of route.ts: Next.js allows only its own exports there.
import type { Case, CaseKind, CaseStatus, Client } from "./cases";

export interface CaseJson {
  id: string; kind: CaseKind; client: Client; title: string; status: CaseStatus; due: string | null;
  atRisk_pence: number; headline: string; question: string;
  alerts: { title: string; amount_pence: number | null }[];
  url: string;
}

// Optional fields /api/decisions forwards to N8N_DECISION_WEBHOOK; present only when a nonempty string.
export interface DecisionWebhookFields { text?: string; case_id?: string; client_id?: string }

// NEXT_PUBLIC_SITE_URL when nonempty, else the request's origin; no trailing slash.
export function siteOrigin(requestUrl: string, configured = process.env.NEXT_PUBLIC_SITE_URL): string {
  return (configured?.trim() || new URL(requestUrl).origin).replace(/\/+$/, "");
}

export function caseJson(c: Case, origin: string): CaseJson {
  return {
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
    url: `${origin.replace(/\/+$/, "")}/cases/${encodeURIComponent(c.id)}`,
  };
}
