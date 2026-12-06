// One client on /clients: its cases from lib/cases, worst status and money at risk summed from Case.atRisk.
import type { Case, CaseStatus, Client } from "../lib/cases";
import type { Source } from "../lib/deal";
import { gbp } from "../lib/scenario";

const REPO = "https://github.com/PersiaF04/countersign/blob/main/samples/keane-keith/pack/";
const srcUrl = (s: Source) => REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");

// Worst first: a held case outranks one waiting for review.
const RANK: CaseStatus[] = ["on-hold", "needs-review", "decided"];
const PILL: Record<CaseStatus, [string, string]> = {
  "on-hold": ["held", "On hold"],
  "needs-review": ["pending", "Needs review"],
  decided: ["ok", "Decided"],
};

export const worstStatus = (cases: Case[]): CaseStatus =>
  RANK.find((s) => cases.some((c) => c.status === s)) ?? "decided";

export default function ClientCard({ client, cases }: { client: Client; cases: Case[] }) {
  const status = worstStatus(cases);
  const [tone, label] = PILL[status];
  const atRisk = cases.reduce((t, c) => t + c.atRisk, 0);
  const open = cases.find((c) => c.status !== "decided") ?? cases[0];
  // One row per sum in atRisk: held alerts, else the case's own sourced verdict figures.
  const parts = cases.flatMap((c) => {
    const held = c.alerts.filter((a) => a.amount);
    if (held.length) return held.map((a) => ({ id: a.id, title: a.title, pence: a.amount!.pence, sources: a.amount!.sources }));
    const sources = c.verdict.figures.flatMap((f) => (typeof f === "object" ? f.sources : []));
    return c.atRisk ? [{ id: c.id, title: c.title, pence: c.atRisk, sources }] : [];
  });
  return (
    <section className="on-dark card flex min-w-0 flex-col gap-3" aria-labelledby={`client-${client.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={`client-${client.id}`} className="card-title">{client.name}</h2>
          {client.contact !== client.name && <p className="mt-1 text-caption text-muted">{client.contact}</p>}
        </div>
        <span className={`pill ${tone}`}><span className="sr-only">Status: </span>{label}</span>
      </div>
      {open?.verdict.headline && <p className="line-clamp-2 text-body text-ink">{open.verdict.headline}</p>}
      <dl className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col justify-between gap-2 rounded-card border border-line bg-ground p-3">
          <dt className="text-caption text-muted">Cases</dt>
          <dd className="num text-title text-ink">{cases.length}</dd>
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-2 rounded-card border border-line bg-ground p-3">
          <dt className="text-caption text-muted">Money at risk</dt>
          <dd className="num text-title text-ink">{gbp(atRisk)}</dd>
        </div>
      </dl>
      {parts.length > 0 && (
        <details className="text-caption text-muted">
          <summary className="flex min-h-11 cursor-pointer items-center underline decoration-line underline-offset-4 hover:text-ink">Show where {gbp(atRisk)} comes from</summary>
          <ul className="flex flex-col gap-2 pb-1">
            {parts.map((a) => (
              <li key={a.id}>
                {a.title} · <span className="num">{gbp(a.pence)}</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {a.sources.map((s, i) => (
                    <a key={i} className="pill num whitespace-normal break-all hover:text-ink" href={srcUrl(s)} target="_blank" rel="noreferrer">{s.file.split("/").pop()}</a>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {open && <a href={`/cases/${open.id}`} className="btn-ghost mt-auto min-h-11! self-start text-body!" aria-label={`View client ${client.name}`}>View client</a>}
    </section>
  );
}
