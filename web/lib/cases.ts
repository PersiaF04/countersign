// The product's core shape: a Case is one client question that a reviewer (an
// accountant) signs off. Every client, whatever the question, renders through it.
// Engine outputs keep their own shape; the adapters below map them onto a Case.
import type { Alert, Figure, Source } from "./deal";
import { fileCaseStore, type CaseStore } from "./caseStore";
import { CASE_FILES, MANIFEST } from "./caseManifest";
import { gbp } from "./scenario";
import { firm } from "./firm";

export type CaseKind = "deal-check" | "cis-check" | "receipts-chase" | "tax-bill-check" | "tax-check" | "vat-check" | "channel-check";
export type CaseStatus = "needs-review" | "on-hold" | "decided";
// Every open case needs review, so only states that change the decision get a pill: [class, label].
export const STATUS_PILL: Partial<Record<CaseStatus, [string, string]>> = { "on-hold": ["held", "On hold"], decided: ["ok", "Decided"] };
/** Names shared by the queue row and the case header, so a route change morphs one into the other. */
export const morphName = (id: string, part: "title" | "pill") => `case-${part}-${id.replace(/[^\w-]/g, "_")}`;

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
  modules: { cash?: boolean; scenarios?: boolean; cis?: boolean; receipts?: boolean };  // extra panels this case can show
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

const LARKHALL: Client = { id: "larkhall", name: "Larkhall Coffee Roasters", contact: "Maya Fernandes" };

export function fromDeal(r: Raw): Case {
  const c = base(r, LARKHALL, "deal-check",
    `Can Larkhall take Steamline's ${Number(r.offer.kg_per_month).toLocaleString("en-GB")} kg/month order?`);
  return { ...c, due: r.offer.reply_by, modules: { cash: true, scenarios: true } };
}

export function fromCis(r: Raw): Case {
  const c = base(r, { id: r.client, name: r.name, contact: r.contact }, "cis-check", r.trigger?.chat_line ?? "CIS check");
  return { ...c, modules: { cis: true } };
}

// The deal check's VAT flag has its own computed amount and sources, so it is its own case.
type Flag = { id: string; title: string; detail: string; rule?: { name: string }; sources: Source[]; amount?: Figure };
export function fromVatFlag(r: Raw): Case | undefined {
  const f = ((r.flags ?? []) as Flag[]).find((x) => x.id === "vat.refund_overstated");
  if (!f?.amount) return undefined;
  const asked = f.sources.find((s) => s.excerpt?.includes("?")) ?? f.sources[0];
  return {
    id: `${LARKHALL.id}-vat-check`,
    kind: "vat-check",
    client: LARKHALL,
    title: `VAT return: refund overstated by at least ${f.amount.display}`,
    ask: { text: asked.excerpt ?? f.title, source: asked },
    status: "needs-review",
    verdict: {
      answer: "act",
      headline: `Add at least ${f.amount.display} of output VAT on market hot drinks before the return is filed`,
      conditions: [f.detail, ...(f.rule ? [`Rule: ${f.rule.name}`] : [])],
      figures: [f.amount],
    },
    alerts: [],
    figures: [f.amount],
    cantTell: [],
    atRisk: f.amount.pence,
    modules: {},
    raw: f,
  };
}

// The preparer's receipt queries: chase what is missing, approve what has a matching receipt.
type Query = { supplier: string; date: string; status: string; amount: Figure; explanation?: { text: string } };
export function fromReceipts(r: Raw): Case {
  const items = r.items as Query[];
  const by = (s: string) => items.filter((i) => i.status === s);
  const [missing, ready, explained] = [by("missing"), by("ready"), by("explained")];
  const line = (i: Query, what: string) => `${i.supplier} ${i.amount.display} (${i.date}): ${what}`;
  const owed = missing.reduce((s, i) => s + i.amount.pence, 0);
  const quarter = String(r.trigger.chat_line).match(/\bQ\d\b/)?.[0];
  return {
    id: `${r.client}-receipts-chase`,
    kind: "receipts-chase",
    client: { id: r.client, name: r.name, contact: r.contact },
    title: `${missing.length} receipts missing${quarter ? ` for ${quarter}` : ""}`,
    ask: { text: r.trigger.chat_line, when: r.trigger.when, source: r.trigger.source },
    status: "needs-review",
    verdict: {
      answer: "chase",
      headline: `Chase ${missing.length} missing receipts (${gbp(owed)}); approve ${ready.length} with matching receipts`,
      conditions: [
        ...missing.map((i) => line(i, "no receipt yet")),
        ...ready.map((i) => line(i, "receipt matches, ready to approve")),
        ...explained.map((i) => line(i, i.explanation?.text ?? "explained")),
      ],
      figures: missing.map((i) => i.amount),
    },
    alerts: [],
    figures: items.map((i) => i.amount),
    cantTell: [],
    question: { text: `Could you send receipts for ${missing.map((i) => `${i.supplier} (${i.amount.display})`).join(", ")}?` },
    atRisk: owed,
    modules: { receipts: true },
    raw: r,
  };
}

// Held money first, then the earliest reply-by date; undated cases last, biggest sum first.
const byUrgency = (a: Case, b: Case) =>
  Number(b.status === "on-hold") - Number(a.status === "on-hold") ||
  (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
  b.atRisk - a.atRisk;

// Each manifest kind maps onto its Case adapters; the deal check also yields the VAT case.
const ADAPTERS: Record<string, (r: Raw) => (Case | undefined)[]> = {
  "deal-check": (r) => [fromDeal(r), fromVatFlag(r)],
  "cis-check": (r) => [fromCis(r)],
  "receipts-chase": (r) => [fromReceipts(r)],
  "tax-bill-check": (r) => [fromTaxBill(r)],
  "tax-check": (r) => [fromTax(r)],
  "channel-check": (r) => [fromChannel(r)],
};
// The loaded firm.json names the firm; a new firm with no cases in the manifest gets an empty desk.
export const FILE_STORE = fileCaseStore(MANIFEST, (file) => CASE_FILES[file]);
/** A firm's cases from any CaseStore adapter, most urgent first; the bundled sample firm's unless `firmId` is given. */
export const casesFrom = (store: CaseStore, firmId = firm.id): Case[] => store.list(firmId)
  .flatMap((c) => {
    const adapt = ADAPTERS[c.kind];
    if (!adapt) throw new Error(`case ${c.id}: no adapter for kind ${c.kind}`);
    return adapt(c.data as Raw);
  })
  .filter((c): c is Case => !!c)
  .sort(byUrgency);
export const CASES: Case[] = casesFrom(FILE_STORE);
export const caseById = (id: string) => CASES.find((c) => c.id === id);
export const casesFor = (clientId: string) => CASES.filter((c) => c.client.id === clientId);
/** URL of the client's receipts file (engine output), when the client has a receipts chase. */
export function receiptsUrl(clientId: string): string | undefined {
  const rc = CASES.find((c) => c.kind === "receipts-chase" && c.client.id === clientId);
  const file = rc && MANIFEST.cases.find((m) => m.id === rc.id)?.file;
  return file ? new URL(file, "https://x/data/cases/").pathname : undefined;
}

export function fromTaxBill(r: Raw): Case {
  return { ...base(r, { id: r.client, name: r.name, contact: r.contact }, "tax-bill-check", r.trigger?.chat_line ?? "Tax bill check"), due: "2027-01-31" };
}

// Landlord tax set-aside (Carter): the standard case layout, no extra panels.
export function fromTax(r: Raw): Case {
  return base(r, { id: r.client, name: r.name, contact: r.contact }, "tax-check", r.trigger?.chat_line ?? "Tax set-aside");
}

// Marram & Moth: how much of every £100 each sales channel (Etsy, Shopify) keeps.
export function fromChannel(r: Raw): Case {
  return base(r, { id: r.client, name: r.name, contact: r.contact }, "channel-check", r.trigger?.chat_line ?? "Channel check");
}
