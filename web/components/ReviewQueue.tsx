// The reviewer's home: every case across clients, held money first, one action per row.
import { CASES, type Case, type CaseStatus } from "../lib/cases";
import { gbp } from "../lib/scenario";

const STATUS: Record<CaseStatus, [string, string]> = {
  "on-hold": ["held", "On hold"],
  "needs-review": ["pending", "Needs review"],
  decided: ["ok", "Decided"],
};
const rank = (c: Case) => (c.status === "on-hold" || c.atRisk > 0 ? 0 : c.status === "needs-review" ? 1 : 2);
const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const sortQueue = (cases: Case[]) =>
  [...cases].sort((a, b) => rank(a) - rank(b) || b.atRisk - a.atRisk || (a.due ?? "9").localeCompare(b.due ?? "9"));

export default function ReviewQueue({ cases = CASES }: { cases?: Case[] }) {
  const rows = sortQueue(cases);
  const open = cases.filter((c) => c.status !== "decided");
  const atRisk = open.reduce((n, c) => n + c.atRisk, 0);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return (
    <section className="on-dark card min-w-0" aria-labelledby="queue-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 id="queue-title" className="card-title">Review queue</h1>
          <p className="mt-1 text-caption text-muted">{today}</p>
        </div>
        {rows.length > 0 && (
          <p className="text-caption text-muted">
            <span className="num">{open.length}</span> {open.length === 1 ? "case needs" : "cases need"} you
            {atRisk > 0 && <> · <span className={`num ${atRisk > 0 ? "text-alert" : ""}`}>{gbp(atRisk)}</span> at risk</>}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="py-3 text-body text-muted">No open cases.</p>
      ) : (
        <ul>
          {rows.map((c) => {
            const [tone, label] = STATUS[c.status];
            return (
              <li key={c.id} className="aprow">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-caption text-muted">{c.client.name}</p>
                  <h2 className="text-body font-medium">{c.title || c.ask.text}</h2>
                  <p className="mt-1 text-caption text-muted">{c.verdict.headline}</p>
                </div>
                <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption">
                  <div className="flex items-baseline gap-1">
                    <dt className="text-muted">At risk</dt>
                    <dd className={`num ${c.atRisk > 0 ? "text-alert" : ""}`}>{gbp(c.atRisk)}</dd>
                  </div>
                  {c.due && (
                    <div className="flex items-baseline gap-1">
                      <dt className="text-muted">Due</dt>
                      <dd className="num">{fmtDate(c.due)}</dd>
                    </div>
                  )}
                </dl>
                <span className={`pill ${tone}`}><span className="sr-only">Status: </span>{label}</span>
                <a href={`/cases/${c.id}`} className="btn-ghost text-caption!" aria-label={`Open ${c.client.name}: ${c.title || c.ask.text}`}>Open <span aria-hidden="true">→</span></a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
