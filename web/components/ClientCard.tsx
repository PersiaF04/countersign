// One client on the /clients dashboard: verdict, alerts and money at risk, all from the engine's JSON.
import { gbp } from "../lib/scenario";

type Source = { file: string; row?: number; page?: number; line?: number };
type Alert = { id: string; title: string; amount?: { label: string; pence: number; sources: Source[] } };
const REPO = "https://github.com/PersiaF04/larkhall-deal-check/blob/main/data/pack/";
const srcUrl = (s: Source) => REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
export type Client = { name: string; contact: string; href: string; verdict: { answer: string; headline: string }; alerts: Alert[] };

const STATUS: Record<string, [string, string]> = {
  yes: ["ok", "Yes"],
  yes_only_if: ["pending", "Yes, only if"],
  no: ["missing", "No"],
  act: ["missing", "Action needed"],
};

export default function ClientCard({ c }: { c: Client }) {
  const [tone, label] = STATUS[c.verdict.answer] ?? ["info", c.verdict.answer];
  const atRisk = c.alerts.reduce((t, a) => t + (a.amount?.pence ?? 0), 0);
  return (
    <section className="on-dark card rise-in [animation-duration:300ms] flex min-w-0 flex-col gap-3" aria-labelledby={`client-${c.href}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id={`client-${c.href}`} className="card-title">{c.name}</h2>
          <p className="mt-1 text-xs text-muted">{c.contact}</p>
        </div>
        <span className={`pill ${tone}`}><span className="sr-only">Status: </span>{label}</span>
      </div>
      <p className="text-sm">{c.verdict.headline}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col justify-between gap-2 rounded-[5px] border border-line bg-ground p-3">
          <span className="text-[11px] leading-snug text-muted">Alerts</span>
          <span className={`num text-[20px] tracking-[-0.5px] ${c.alerts.length ? "text-alert" : "text-ink"}`}>{c.alerts.length}</span>
        </div>
        <div className="flex min-w-0 flex-col justify-between gap-2 rounded-[5px] border border-line bg-ground p-3">
          <span className="text-[11px] leading-snug text-muted">Money at risk</span>
          <span className={`num text-[20px] tracking-[-0.5px] ${atRisk ? "text-alert" : "text-ink"}`}>{gbp(atRisk)}</span>
        </div>
      </div>
      {c.alerts.length > 0 && (
        <ul className="space-y-1 text-xs text-muted">
          {c.alerts.map((a) => (
            <li key={a.id}>
              {a.title}{a.amount && ` · ${a.amount.label}`}
              <div className="mt-1 flex flex-wrap gap-2">
                {a.amount?.sources.map((s, i) => (
                  <a key={i} className="break-all font-mono text-[12px] underline underline-offset-4 hover:text-ink" href={srcUrl(s)} target="_blank" rel="noreferrer">{s.file.split("/").pop()}</a>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      <a href={c.href} className="btn-ghost mt-auto self-start">Open {c.name}</a>
    </section>
  );
}
