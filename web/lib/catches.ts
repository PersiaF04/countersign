// Advise Level 3: what each case spotted that the client did not ask about, so the reviewer sees it first.
import type { Case } from "./cases";
import type { Alert, Figure, Source } from "./deal";
import { gbp } from "./scenario";
import { sourceUrl } from "./sourceLink";
import carter from "../public/data/carter/catches.json";
import jordanLee from "../public/data/jordan-lee/catches.json";
import larkhall from "../public/data/larkhall/catches.json";

// A sample-pack file opens on GitHub, a Xero record in Xero (#549); anything else is plain text (no href).
export const srcUrl = (s: Source) => sourceUrl(s) ?? undefined;

const stating = (f: Figure) =>
  f.sources.find((s) => [gbp(Math.abs(f.pence)), (Math.abs(f.pence) / 100).toFixed(2)].some((t) => s.excerpt?.includes(t)));

// The source that states the figure itself (its amount in the excerpt), else the figure's first source.
export const figureSource = (f: Figure) => stating(f) ?? f.sources[0];

// Every record behind a figure (#572): the source stating its amount, else all of them — a total
// over several records is stated by no one source, so each contributing record gets its own link.
export const figureSources = (f: Figure) => {
  const s = stating(f);
  return s ? [s] : f.sources;
};

export interface Catch { alert: Alert; case: Case }

/** One line of `<client>/catches.json` (engine/CONTRACT.md), already in engine rank order. */
export interface EngineCatch {
  id: string; kind?: string; severity: string; title: string; detail: string; action?: string;
  pence?: number; deadline?: string | null; rule?: Alert["rule"];
  sources?: ({ file_id: string; row?: string | number; excerpt?: string } | Source)[]; // Source: given in manifest params
  invoice?: string | null; // bank_change: the bill a diverted payment would pay
  known_phone?: string | null; // bank_change: the payee's number on file, the one to call back
  new_account?: string | null; // bank_change: the details the hold is about
}
// A case alert the engine catch stands for: same id, its kind, or (bank_change vs the deal's phish alert) the same invoice.
const same = (a: Alert, e: EngineCatch) => a.id === e.id || a.id === e.kind || (!!e.invoice && a.invoice === e.invoice);
// Clients the engine has run; any other client's catches come from its case alerts.
export const ENGINE_CATCHES: Record<string, EngineCatch[]> = { carter, "jordan-lee": jordanLee, larkhall } as Record<string, EngineCatch[]>;

// Asked: the answer already uses the alert's amount, or the question back to the client draws on its sources.
export function isAsked(c: Case, a: Alert): boolean {
  const answer = new Set((c.verdict.figures as unknown[]).map((f) => (typeof f === "string" ? f : (f as { id: string }).id)));
  const q = (c.question as { source?: Source } | undefined)?.source?.file;
  return (!!a.amount && answer.has(a.amount.id)) || (!!q && !!a.sources?.some((s) => s.file === q));
}

// The engine's catch with the case alert it stands for. Engine sources that open somewhere (a sample-pack path, a
// Xero record, #549) stay, beside store-only ids such as a bank-change email or the CSV copy of a Xero payment;
// with none, the case alert's sources stand in. With neither, the figure has no link and is not shown. Whether
// the links cover every record in a total is #572.
function fromEngine(e: EngineCatch, alerts: Alert[]): Alert {
  const was = alerts.find((a) => same(a, e));
  const linkable = (e.sources ?? []).filter((s): s is Source => "file" in s && sourceUrl(s) != null);
  const sources = linkable.length ? linkable : was?.amount?.sources ?? was?.sources ?? [];
  const amount = e.pence != null && sources.length ? { id: was?.amount?.id ?? e.id, label: "Amount", pence: e.pence, display: gbp(e.pence), sources } : was?.amount;
  // Matched only by invoice (bank_change vs the deal's phish alert): the case alert's own words stay.
  const words = was && was.id !== e.id && was.id !== e.kind ? { title: was.title, detail: was.detail, action: was.action } : {};
  return { ...was, ...e, ...words, amount, sources, due: e.deadline ?? was?.due } as Alert;
}

/** A client's catches: the engine's where it has run (plus case alerts no engine check covers yet), else case alerts. */
export function clientCatches(cases: Case[], engine = ENGINE_CATCHES): Catch[] {
  const ranked = engine[cases[0]?.client.id];
  const all = cases.flatMap((c) => c.alerts.map((alert) => ({ alert, case: c })));
  if (!ranked) return all;
  const covered = (a: Alert) => ranked.some((e) => same(a, e));
  const mine = ranked.map((e) => {
    const home = all.find(({ alert: a }) => same(a, e))?.case ?? cases[0];
    return { alert: fromEngine(e, home.alerts), case: home };
  });
  return [...mine, ...all.filter(({ alert }) => !covered(alert))];
}

// engine/catches/rank.py: red before amber, then the sooner deadline (none last), then more money, then id.
const SEVERITY: Record<string, number> = { red: 0, amber: 1 };
const deadline = (a: Alert) => ((a.deadline ?? a.due) as string | null | undefined) || "9999-12-31";
export const byRank = ({ alert: x }: Catch, { alert: y }: Catch) =>
  (SEVERITY[x.severity] ?? 2) - (SEVERITY[y.severity] ?? 2) ||
  deadline(x).localeCompare(deadline(y)) ||
  Math.abs(y.amount?.pence ?? 0) - Math.abs(x.amount?.pence ?? 0) ||
  x.id.localeCompare(y.id);

export function spottedNotAsked(cases: Case[], engine = ENGINE_CATCHES): Catch[] {
  return [...new Set(cases.map((c) => c.client.id))]
    .flatMap((id) => clientCatches(cases.filter((c) => c.client.id === id), engine))
    .filter(({ alert, case: c }) => c.status !== "decided" && !isAsked(c, alert))
    .sort(byRank);
}
