// The product's core shape: a Case is one client question that a reviewer (an
// accountant) signs off. Every client, whatever the question, renders through it.
// Engine outputs keep their own shape; the adapters below map them onto a Case.
import type { Alert, Figure, Source } from "./deal";
import deal from "../public/data/deal.json";
import hughes from "../public/data/hughes.json";

export type CaseKind = "deal-check" | "cis-check" | "channel-check";
export type CaseStatus = "needs-review" | "on-hold" | "decided";

export interface Client { id: string; name: string; contact: string }
export interface Ask { text: string; when?: string; source?: Source }

export interface Case {
  id: string;
  kind: CaseKind;
  client: Client;
  title: string;          // the question in the reviewer's words
  ask: Ask;               // what the client actually said, with its source
  due?: string;           // ISO date the client must reply by
  status: CaseStatus;
  verdict: { answer: string; headline: string; conditions: string[]; figures: Figure[] };
  alerts: Alert[];
  figures: Figure[];
  cantTell: string[];
  question?: { text: string; why?: string };   // the one question back to the client
  atRisk: number;         // pence at risk: held payments + money owed back
  modules: { cash?: boolean; scenarios?: boolean; cis?: boolean };  // extra panels this case can show
  raw: unknown;           // the engine output, for case-specific panels
}

type Raw = Record<string, any>;
const sumAlerts = (a: Alert[]) => a.reduce((s, x) => s + (x.amount?.pence ?? 0), 0);
const contactQuestion = (r: Raw) => {
  const k = Object.keys(r).find((x) => x.startsWith("question_for_"));
  return k ? (r[k] as { text: string; why?: string }) : undefined;
};

function base(r: Raw, client: Client, kind: CaseKind, title: string): Case {
  const alerts = (r.alerts ?? []) as Alert[];
  return {
    id: `${client.id}-${kind}`,
    kind,
    client,
    title,
    ask: { text: r.trigger?.chat_line ?? "", when: r.trigger?.when, source: r.trigger?.source },
    status: alerts.length ? "on-hold" : "needs-review",
    verdict: { headline: r.verdict.headline ?? r.verdict.answer, ...r.verdict },
    alerts,
    figures: (r.figures ?? []) as Figure[],
    cantTell: (r.cant_tell ?? []) as string[],
    question: contactQuestion(r),
    atRisk: sumAlerts(alerts),
    modules: {},
    raw: r,
  };
}

export function fromDeal(r: Raw): Case {
  const c = base(r, { id: "larkhall", name: "Larkhall Coffee Roasters", contact: "Maya Fernandes" }, "deal-check",
    `Can Larkhall take Steamline's ${Number(r.offer.kg_per_month).toLocaleString("en-GB")} kg/month order?`);
  return { ...c, due: r.offer.reply_by, modules: { cash: true, scenarios: true } };
}

export function fromCis(r: Raw): Case {
  const c = base(r, { id: r.client, name: r.name, contact: r.contact }, "cis-check", r.trigger?.chat_line ?? "CIS check");
  return { ...c, modules: { cis: true } };
}

export const CASES: Case[] = [fromDeal(deal as Raw), fromCis(hughes as Raw), fromChannel(marramMoth as Raw)];
export const caseById = (id: string) => CASES.find((c) => c.id === id);
export const casesFor = (clientId: string) => CASES.filter((c) => c.client.id === clientId);

// Marram & Moth: how much of every £100 each sales channel (Etsy, Shopify) keeps.
import marramMoth from "../public/data/marram-moth.json";
export function fromChannel(r: Raw): Case {
  return base(r, { id: r.client, name: r.name, contact: r.contact }, "channel-check", r.trigger?.chat_line ?? "Channel check");
}
