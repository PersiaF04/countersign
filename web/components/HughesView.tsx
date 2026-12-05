"use client";

// Hughes CIS check in the deal page's structure: verdict hero, a static check timeline built from the
// engine's hughes.json (no simulated run), figure tiles that open the source drawer, labelled gaps.
import { useState } from "react";
import type { Figure, Source } from "../lib/deal";
import SourceDrawer from "./SourceDrawer";
import SourcePeek from "./SourcePeek";

type CisRow = { invoice: string; gross: number; labour: number; net_paid: number; cis_taken: number; rate: number; over: number; sources: Source[] };
type Alert = { id: string; title: string; detail: string; action: string; amount: Figure; rule: { name: string; url: string }; sources: Source[] };
export type Hughes = {
  name: string; contact: string;
  trigger: { chat_line: string; source: Source };
  alerts: Alert[];
  verdict: { answer: string; headline: string; conditions: string[]; figures: string[] };
  cis: CisRow[]; figures: Figure[]; cant_tell: string[];
  question_for_sam: { text: string; why: string; source: Source };
};
type Drawer = { title: string; sources: Source[]; how?: string; display?: string };
type Status = "done" | "flag" | "person";

const REPO = "https://github.com/PersiaF04/larkhall-deal-check/blob/main/data/pack/";
const srcUrl = (s: Source) => REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
const where = (s: Source) => [s.row && `row ${s.row}`, s.page && `page ${s.page}`, s.line && `line ${s.line}`].filter(Boolean).join(", ");
const gbp = (p: number) => "£" + (p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 });
const uniq = (ss: Source[]) => [...new Map(ss.map((s) => [`${s.file}|${where(s)}`, s])).values()];
const STATUS: Record<Status, [string, string]> = { done: ["Done", "ok"], flag: ["Flagged", "missing"], person: ["Needs a person", "pending"] };

function Tile({ f, open }: { f: Figure; open: (d: Drawer) => void }) {
  const none = f.sources.length === 0;
  return (
    <button aria-haspopup="dialog" disabled={none} onClick={() => open({ title: f.label, sources: f.sources, how: f.how, display: f.display })}
      className="group relative flex min-w-0 flex-col justify-between gap-2 rounded-[5px] border border-line bg-ground p-3 text-left transition-colors duration-150 hover:border-[#555] motion-reduce:transition-none">
      <span className="break-words text-[11px] leading-snug text-muted">{f.label}</span>
      <span className="num text-[20px] tracking-[-0.5px] text-ink">{f.display}</span>
      <span className="text-[11px] text-muted">{none ? "No source in the pack" : `${f.sources.length} sources`}</span>
      <SourcePeek sources={f.sources} />
    </button>
  );
}

export default function HughesView({ data }: { data: Hughes }) {
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const open = (d: Drawer) => setDrawer(d);
  const alert = data.alerts[0];
  const byId = new Map(data.figures.map((f) => [f.id, f]));
  const heroFigs = data.verdict.figures.map((id) => byId.get(id) ?? { id, label: `${id}: not in hughes.json`, pence: 0, display: "n/a", sources: [] });
  const cisSources = data.cis.flatMap((c) => c.sources);
  const highRate = data.cis.filter((c) => c.rate > 0.2);

  const steps: { title: string; status: Status; result: React.ReactNode; sources: Source[] }[] = [
    { title: "Read Sam's question", status: "done", result: <>&ldquo;{data.trigger.chat_line}&rdquo;</>, sources: [data.trigger.source] },
    { title: "Match Brixmoor payments to invoices", status: "done", result: <><b className="num">{data.cis.length}</b> invoices matched to bank credits ({data.cis.map((c) => c.invoice).join(", ")})</>, sources: cisSources },
    { title: "Work out the CIS rate per invoice", status: highRate.length ? "flag" : "done", result: <span className="num">{data.cis.map((c) => `${c.invoice} ${Math.round(c.rate * 100)}%`).join(", ")}</span>, sources: cisSources },
    ...(alert ? [{ title: "Check Sam's registered rate", status: "flag" as Status, result: <span className="text-alert">{alert.title}</span>, sources: alert.sources }] : []),
    { title: "Verdict", status: "done", result: data.verdict.headline, sources: uniq(heroFigs.flatMap((f) => f.sources)) },
    { title: "Question for Sam", status: "person", result: <>{data.question_for_sam.text}<span className="mt-0.5 block text-[12px]">Why: {data.question_for_sam.why}</span></>, sources: uniq([data.question_for_sam.source, ...(alert?.sources ?? [])]) },
  ];

  return (
    <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-5">
      <div className="flex flex-wrap gap-1.5">
        <span className="pill">Keane &amp; Keith</span><span className="pill">CIS check</span><span className="pill">{data.name}</span>
      </div>

      <section aria-labelledby="hughes-verdict" className="on-dark card min-w-0">
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="pill pending"><span className="sr-only">Status: </span>verdict · {data.verdict.answer}</span>
          <span className="pill">B1</span>
        </div>
        <h1 id="hughes-verdict" className="display-title text-[26px] sm:text-[32px]">{data.verdict.headline}</h1>
        <p className="mt-2 text-[13px] text-muted max-md:text-sm">
          {data.contact} asked: &ldquo;{data.trigger.chat_line}&rdquo;{" "}
          <button className="underline hover:text-ink" aria-haspopup="dialog" onClick={() => open({ title: "Sam's question", sources: [data.trigger.source] })}>chat line {data.trigger.source.line}</button>
        </p>
        <ol className="mt-3 border-t border-[#444]">
          {data.verdict.conditions.map((c, i) => (
            <li key={c} className="grid grid-cols-[2rem_minmax(0,1fr)] border-b border-line py-2.5 text-[13px] text-[#ddd] max-md:text-sm">
              <span className="num text-muted">{String(i + 1).padStart(2, "0")}</span><span>{c}</span>
            </li>
          ))}
        </ol>
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">{heroFigs.map((f) => <Tile key={f.id} f={f} open={open} />)}</div>
      </section>

      {alert && (
        <section className="on-dark card min-w-0 border-alert!">
          <div className="mb-2 flex flex-wrap items-center gap-2"><span className="pill missing">alert</span><h2 className="card-title">{alert.title}</h2></div>
          <p className="text-[13px] max-md:text-sm">{alert.detail}</p>
          <p className="mt-2 text-[13px] font-medium text-alert max-md:text-sm">{alert.action}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="pill hover:text-ink" aria-haspopup="dialog" onClick={() => open({ title: alert.title, sources: alert.sources })}>Sources ({alert.sources.length})</button>
            <a className="pill info whitespace-normal" href={alert.rule.url} target="_blank" rel="noreferrer">{alert.rule.name}</a>
          </div>
        </section>
      )}

      <section aria-labelledby="hughes-run" className="on-dark card min-w-0">
        <h2 id="hughes-run" className="card-title mb-1">CIS check: Sam&apos;s question to the verdict</h2>
        <p className="mb-2 text-[11px] text-muted">Steps read from the engine&apos;s hughes.json; this is the finished check, not a live run.</p>
        <ol>
          {steps.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-2 border-b border-line py-2 text-[13px] last:border-b-0 max-md:text-sm">
              <span className="num pt-0.5 text-muted">{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-medium">{s.title}<span className={`pill ${STATUS[s.status][1]}`}><span className="sr-only">Status: </span>{STATUS[s.status][0]}</span></div>
                <div className="break-words text-muted">{s.result}</div>
              </div>
              <button className="pill hover:text-ink" aria-haspopup="dialog" aria-label={`Sources for ${s.title}`} onClick={() => open({ title: s.title, sources: s.sources })}>{s.sources.length} evidence</button>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="hughes-cis" className="on-dark card min-w-0">
        <h2 id="hughes-cis" className="card-title mb-2">Brixmoor invoices</h2>
        {data.cis.map((c) => (
          <button key={c.invoice} aria-haspopup="dialog"
            onClick={() => open({ title: `${c.invoice}: CIS at ${Math.round(c.rate * 100)}%`, sources: c.sources, display: gbp(c.over) + " over 20%", how: `${gbp(c.gross)} invoiced, ${gbp(c.net_paid)} paid, ${gbp(c.cis_taken)} CIS on ${gbp(c.labour)} labour` })}
            className="group relative flex w-full flex-wrap items-baseline justify-between gap-x-4 border-b border-line py-2.5 text-left hover:bg-green-soft">
            <span className="num text-sm">{c.invoice}</span>
            <span className="text-[12px] text-muted">paid <span className="num">{gbp(c.net_paid)}</span> of <span className="num">{gbp(c.gross)}</span> · CIS <span className="num">{Math.round(c.rate * 100)}%</span></span>
            <span className={`num text-base ${c.over > 0 ? "text-alert" : "text-ink"}`}>{gbp(c.over)}</span>
            <SourcePeek sources={c.sources} />
          </button>
        ))}
      </section>

      <section className="on-dark card min-w-0">
        <h2 className="card-title mb-2">Not in the records</h2>
        <ul className="list-disc space-y-1 pl-5 text-[13px] max-md:text-sm">{data.cant_tell.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="mt-2 text-[11px] text-muted">No cash forecast or drafted reply for Hughes: the engine builds neither for this client.</p>
      </section>

      {drawer && (
        <SourceDrawer labelledBy="drawer-title" onClose={() => setDrawer(null)}>
          <div className="flex items-start justify-between gap-3 border-b border-[#333] pb-3">
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase text-[#777]">Source</div>
              <h3 id="drawer-title" className="card-title">{drawer.title}</h3>
              {drawer.display && <div className="num mt-1 text-[22px] tracking-[-0.5px]">{drawer.display}</div>}
            </div>
            <button onClick={() => setDrawer(null)} className="btn-ghost">Close</button>
          </div>
          {drawer.how && <p className="mt-4 rounded-[5px] border border-line bg-ground p-3 text-[13px] text-[#ccc]"><span className="font-medium text-ink">How: </span>{drawer.how}</p>}
          <ul className="mt-4 space-y-4">
            {drawer.sources.map((s, i) => (
              <li key={i} className="text-sm">
                <a href={srcUrl(s)} target="_blank" rel="noreferrer" className="inline-block max-w-full break-all rounded-[3px] bg-[#242424] px-1.5 py-0.5 font-mono text-[11px] text-[#ccc] hover:bg-white hover:text-black">{s.file}</a>
                <div className="mt-1 font-mono text-[11px] text-muted">{where(s)}</div>
                {s.excerpt && <pre className="mt-1.5 whitespace-pre-wrap rounded-[5px] border border-line bg-ground p-3 font-mono text-[11px] leading-relaxed text-[#ccc] [overflow-wrap:anywhere]">{s.excerpt}</pre>}
              </li>
            ))}
          </ul>
        </SourceDrawer>
      )}
    </main>
  );
}
