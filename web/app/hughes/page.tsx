// Second client, same engine: Sam Hughes's CIS check, read from the engine's hughes.json.
import data from "../../public/data/hughes.json";
import Workspace from "../../components/Workspace";

type Source = { file: string; row?: number; page?: number; line?: number; excerpt?: string };
const REPO = "https://github.com/PersiaF04/larkhall-deal-check/blob/main/data/pack/";
const srcUrl = (s: Source) => REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
const where = (s: Source) => (s.row ? `row ${s.row}` : s.line ? `line ${s.line}` : `page ${s.page}`);

function Chips({ sources }: { sources: Source[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {sources.map((s, i) => (
        <a key={i} className="pill whitespace-normal break-all hover:text-ink" href={srcUrl(s)} target="_blank" rel="noreferrer" title={s.excerpt}>
          {s.file.split("/").pop()} · {where(s)}
        </a>
      ))}
    </div>
  );
}

export const metadata = { title: "Hughes Build & Renovate · CIS check" };

export default function HughesPage() {
  const alert = data.alerts[0];
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-5">
        <div className="flex flex-wrap gap-1.5">
          <span className="pill">Keane &amp; Keith</span>
          <span className="pill">CIS check</span>
          <span className="pill">{data.name}</span>
        </div>
        <h1 className="display-title text-[26px] sm:text-[32px]">{data.verdict.headline}</h1>
        <p className="text-sm text-muted">
          Sam asked: “{data.trigger.chat_line}” <a className="underline" href={srcUrl(data.trigger.source)} target="_blank" rel="noreferrer">chat line {data.trigger.source.line}</a>
        </p>

        <section className="on-dark card min-w-0 border-alert!">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="pill missing">alert</span>
            <h2 className="card-title">{alert.title}</h2>
          </div>
          <p className="text-sm">{alert.detail}</p>
          <p className="mt-2 text-sm"><span className="num text-alert">{alert.amount.display}</span> too much deducted · {alert.action}</p>
          <a className="pill info mt-2 whitespace-normal" href={alert.rule.url} target="_blank" rel="noreferrer">{alert.rule.name}</a>
          <Chips sources={alert.sources} />
        </section>

        <section className="on-dark card min-w-0">
          <h2 className="card-title mb-2">Figures</h2>
          {data.figures.map((f) => (
            <div key={f.id} className="aprow block!">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{f.label}</span>
                <span className="num text-base">{f.display}</span>
              </div>
              <p className="mt-1 text-xs text-muted">{f.how}</p>
              <Chips sources={f.sources} />
            </div>
          ))}
        </section>

        <section className="on-dark card min-w-0">
          <h2 className="card-title mb-2">What the records can’t tell us</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">{data.cant_tell.map((c) => <li key={c}>{c}</li>)}</ul>
        </section>

        <section className="on-dark card min-w-0">
          <span className="pill pending mb-2">Question for Sam</span>
          <p className="text-sm font-medium">{data.question_for_sam.text}</p>
          <p className="mt-1 text-xs text-muted">{data.question_for_sam.why}</p>
          <Chips sources={[data.question_for_sam.source]} />
        </section>
      </main>
    </Workspace>
  );
}
