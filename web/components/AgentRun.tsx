"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Deal } from "../lib/deal";
import { DECISION_EVENT } from "./ActivityLog";
import MobileMore from "./MobileMore";
import { record } from "../lib/notifications";
import { publish } from "../lib/activity";

type Status = "queued" | "running" | "done" | "person" | "blocked";
type Step = { title: string; status: Status; result?: React.ReactNode; evidence?: number; to: string };
type Tick = { text: string; ok: boolean };

const TITLES: [string, string][] = [
  ["Read Maya's files", "sec-R1"], ["Extract Steamline's offer", "sec-R1"], ["Check supplier emails", "sec-A0"],
  ["Rebuild cash from the bank", "sec-B2"], ["Forecast the deal", "sec-B2"], ["Verdict", "sec-B1"],
  ["Draft the reply to Maya", "sec-F1"], ["Figure checker", "sec-F1"], ["Fiona decides", "sec-Z1"],
];
// From/Subject headers of the alert's source email (data/pack/clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml).
const BANK_EMAIL = { from: "accounts@bluebell-coffee.test", subject: "URGENT: Updated Bank Details for Bluebell Coffee Imports Ltd", source: "clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml" };
const fresh = (): Step[] => TITLES.map(([title, to]) => ({ title, to, status: "queued" }));
const gbp = (p: number) => (p < 0 ? "-" : "") + "£" + (Math.abs(p) / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const LABEL: Record<string, (d: Deal) => string> = {
  kg_per_month: (d) => `${d.offer.kg_per_month.toLocaleString("en-GB")} kg/month`, start: (d) => `starts ${short(d.offer.start)}`,
  payment_days: (d) => `${d.offer.payment_days} days`, months: (d) => `${d.offer.months} months`,
  price_fixed: () => "price fixed", reply_by: (d) => `reply by ${short(d.offer.reply_by)}`,
};

const saved = (action: string, id: unknown, via: string) =>
  window.dispatchEvent(new CustomEvent("decision-saved", { detail: { action, id, via } }));

function CountUp({ to, run, ms = 700 }: { to: number; run: boolean; ms?: number }) {
  const [v, setV] = useState(run ? 0 : to);
  useEffect(() => {
    if (!run) return setV(to);
    let raf = 0; const t0 = performance.now();
    const f = (t: number) => { const k = Math.min(1, (t - t0) / ms); setV(Math.round(to * k)); if (k < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to, run, ms]);
  return <span className={`num font-semibold ${v < 0 ? "text-alert" : "text-ink"}`}>{gbp(v)}</span>;
}

const STATUS_TEXT: Record<Status, string> = { queued: "Queued", running: "Running", done: "Done", person: "Needs a person", blocked: "Blocked" };
const ICON: Record<Status, React.ReactNode> = {
  queued: <span className="h-3 w-3 rounded-full border border-line bg-paper" />,
  running: <span className="ring-in h-3 w-3 rounded-full bg-green outline-2 outline-offset-2 outline-green/50" />,
  done: <span className="bg-paper font-bold text-green">✓</span>,
  person: <span className="h-3 w-3 rounded-full bg-amber" />,
  blocked: <span className="bg-paper font-bold text-alert">✕</span>,
};
const FINAL = TITLES.length - 1;
const settled = (s: Status) => s !== "queued" && s !== "running";

export default function AgentRun({ deal, onDecided }: { deal: Deal; onDecided?: (action: string, saved: string) => void }) {
  const [steps, setSteps] = useState<Step[]>(fresh);
  const [draft, setDraft] = useState("");
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [gate, setGate] = useState<string>("");
  const runId = useRef(0);
  const motion = useRef(true);
  const head = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [shown, setShown] = useState(false);

  const run = useCallback(async () => {
    const id = ++runId.current;
    motion.current = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, motion.current ? ms : 0));
    const alive = () => runId.current === id;
    const set = (i: number, s: Partial<Step>) => {
      if (!alive()) return;
      setSteps((p) => p.map((x, j) => (j === i ? { ...x, ...s } : x)));
      if (s.status && s.status !== "queued" && s.status !== "running")
        publish(`${TITLES[i][0]}${typeof s.result === "string" ? `: ${s.result}` : s.status === "done" ? " ✓" : s.status === "blocked" ? " ✕ blocked" : " · needs a person"}`, s.status === "done" ? "ok" : s.status === "blocked" ? "alert" : "pending");
    };
    setSteps(fresh()); setDraft(""); setTicks([]); setGate("");
    const step = async (i: number, s: Partial<Step>, ms = 800) => { set(i, { status: "running" }); await wait(ms); if (alive()) set(i, { status: "done", ...s }); };

    const inbox = (deal as Deal & { inbox?: { imported: { file: string; kind: string }[]; duplicates: unknown[]; needs_person: { file: string }[] } }).inbox;
    const imp = inbox?.imported ?? [], dup = inbox?.duplicates ?? [], np = inbox?.needs_person ?? [];
    await step(0, {
      status: np.length ? "person" : "done", evidence: imp.length + np.length,
      result: <>Imported <b className="num">{imp.length}</b> files ({imp.map((f) => f.kind.replace("whatsapp_", "")).join(", ")}), <b className="num">{dup.length}</b> duplicates skipped, <b className="num">{np.length}</b> sent to &ldquo;needs a person&rdquo;
        <MobileMore clamp="max-md:max-h-16"><span className="mt-1 flex flex-wrap gap-1">{[...imp, ...np].map((f) => <span key={f.file} className={`num rounded-[3px] max-md:max-w-full max-md:truncate border px-1.5 text-[11px] max-md:text-xs ${imp.includes(f as never) ? "border-green text-green" : "border-amber-line text-amber"}`}>{f.file.split("/").pop()}</span>)}</span></MobileMore></>,
    });

    const checks = deal.offer.checks ?? [];
    set(1, { status: "running", evidence: checks.length });
    for (let k = 1; k <= checks.length && alive(); k++) {
      await wait(180);
      set(1, { result: <span className="num">{checks.slice(0, k).map((c) => `${LABEL[c.field]?.(deal) ?? c.field} ${c.ok ? "✓" : "✕"}`).join(", ")}</span> });
    }
    set(1, { status: checks.every((c) => c.ok) ? "done" : "person" });

    const a = deal.alerts[0];
    set(2, { status: "running" }); await wait(900);
    set(2, { status: "blocked", evidence: a?.sources?.length ?? 0, result: <span className="font-semibold text-alert">{a?.amount?.display} payment HELD: {a?.title} · n8n: logging…</span> });
    const hold = await fetch("/api/hold", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...BANK_EMAIL, invoice_id: a?.invoice, amount: a?.amount ? (a.amount.pence / 100).toFixed(2) : undefined }) })
      .then((r) => r.json()).catch(() => ({ logged: false, error: "request failed" }));
    record({ kind: "hold", logged: !!hold.logged, id: hold.id, error: hold.error, at: new Date().toISOString() });
    if (hold.logged && alive()) saved("hold", hold.id, hold.via);
    if (alive()) publish(hold.logged ? `HOLD logged in n8n${hold.id ? ` #${hold.id}` : ""}` : `n8n not reached (${hold.error})`, hold.logged ? "alert" : "pending", "n8n");
    set(2, { result: <span className="font-semibold text-alert">{a?.amount?.display} payment HELD: {a?.title} · {hold.logged ? `n8n: HOLD logged${hold.id ? ` #${hold.id}` : ""}` : `n8n not reached (${hold.error})`}</span> });

    const dip = deal.figures.find((f) => f.id === "bank.mid_month_dip");
    await step(3, { evidence: deal.series.dates.length, result: <><b className="num">{deal.series.dates.length}</b> daily points rebuilt; mid-month dip <b className="num">{dip?.display}</b></> });

    const low0 = Math.min(...deal.series.without_deal);
    await step(4, { evidence: 2, result: <>Lowest balance on current books <CountUp to={low0} run={motion.current} />; with the deal <CountUp to={deal.series.low_point.pence} run={motion.current} /> on <span className="num">{short(deal.series.low_point.date)}</span></> }, 900);
    await step(5, { evidence: deal.verdict.figures.length, result: <span className="font-semibold text-ink">{deal.verdict.headline}</span> }, 700);

    set(6, { status: "running" });
    const d = await fetch("/api/draft", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
      .then((r) => r.json()).catch(() => ({ status: "error", draft: "" }));
    const text: string = d.draft ?? "";
    for (let k = 0; k <= text.length && alive(); k += 6) { setDraft(text.slice(0, k)); await wait(16); }
    if (!alive()) return;
    setDraft(text);
    set(6, { status: d.status === "error" ? "blocked" : "done", evidence: text.length ? 1 : 0, result: d.status === "error" ? `Draft failed: ${d.error ?? "request failed"}` : d.replayed ? `Recorded replay: model not called live (${d.replay_reason ?? "no key"})` : "Drafted live by the model" });

    const all: Tick[] = [...(d.matched ?? []).map((t: string) => ({ text: t, ok: true })), ...(d.unmatched ?? []).map((u: { text: string }) => ({ text: u.text, ok: false }))];
    set(7, { status: "running", evidence: all.length });
    for (let k = 1; k <= all.length && alive(); k++) { await wait(140); setTicks(all.slice(0, k)); }
    set(7, { status: all.some((t) => !t.ok) ? "blocked" : "done", result: `${all.filter((t) => t.ok).length} of ${all.length} figures and dates match the books` });

    set(8, { status: "person", result: "Waiting for Fiona" });
  }, [deal]);

  // Auto-run once per page load; "Run again" re-runs on demand. Depending on [run] re-ran the
  // whole pipeline (and posted a new n8n hold) every time the parent passed a new deal object.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
  }, [run]);
  useEffect(() => () => { runId.current++; }, []);

  async function decide(action: string) {
    setGate("Saving…");
    const j = await fetch("/api/decisions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item: "deal", action, by: "Fiona" }) })
      .then((r) => r.json()).catch(() => ({ persisted: false, error: "request failed" }));
    if (j.persisted) saved(action, j.id, j.via);
    window.dispatchEvent(new Event(DECISION_EVENT));
    const msg = j.persisted ? `Saved via ${j.via}${j.id ? ` #${j.id}` : ""}` : `Not saved: ${j.error ?? "no decision store connected"}`;
    setGate(msg);
    setOpen((o) => ({ ...o, [FINAL]: true }));
    onDecided?.(action, msg);
    record({ kind: "decision", item: "deal", action, saved: msg, at: new Date().toISOString() });
    publish(`Decision ${action}: ${msg}`, j.persisted ? "ok" : "pending", "decision");
    setSteps((p) => p.map((x, i) => (i === 8 ? { ...x, status: "done", evidence: 1, result: `Fiona chose ${action}. ${msg}` } : x)));
    requestAnimationFrame(() => { if (document.activeElement === document.body) head.current?.focus(); });
  }

  const people = steps.filter((s) => s.status === "person").length;
  return (
    <section id="agent-run" className="on-dark card">
      <div className={`flex flex-wrap items-center justify-between gap-4 ${shown ? "mb-3" : ""}`}>
        <h2 ref={head} tabIndex={-1} className="card-title">
          <button type="button" aria-expanded={shown} aria-controls="ar-steps" onClick={() => setShown((v) => !v)} className="flex items-center gap-1.5 text-left hover:text-green">
            <span aria-hidden="true" className={`text-[10px] text-muted transition-transform duration-200 motion-reduce:transition-none ${shown ? "rotate-90" : ""}`}>▶</span>
            <span className="sr-only">Agent run: </span>{steps.length} checks · {!steps.every((s) => settled(s.status)) ? "running" : `${people} ${people === 1 ? "needs" : "need"} a person`} — {shown ? "hide run" : "see run"}
          </button>
        </h2>
        {shown && <button onClick={run} className="btn-ghost">Run again</button>}
      </div>
      <ol id="ar-steps" hidden={!shown} className="relative">
        <span aria-hidden="true" className="absolute top-4 bottom-4 left-3 w-px -translate-x-1/2 bg-line max-md:left-2.5">
          <span className="block h-full origin-top bg-ink/50 transition-transform duration-700 ease-out motion-reduce:transition-none" style={{ transform: `scaleY(${Math.min(1, steps.filter((s) => settled(s.status)).length / FINAL)})` }} />
        </span>
        {steps.map((s, i) => {
          const last = i === FINAL, active = s.status === "running" || (last && s.status === "person");
          const expanded = open[i] ?? s.status !== "queued";
          const body = s.result || (i === 6 && draft) || (i === 7 && ticks.length > 0);
          return (
          <li key={s.title} className={`grid grid-cols-[1.5rem_2rem_minmax(0,1fr)_auto] items-start gap-2 border-b border-line py-2 text-[13px] last:border-b-0 max-md:grid-cols-[1.25rem_1.5rem_minmax(0,1fr)_auto] max-md:text-sm ${s.status === "queued" ? "opacity-50" : "rise-in"} ${s.status === "blocked" && i === 2 ? "bg-alert-soft" : ""} ${last ? "bg-green-soft py-3" : ""}`}>
            <span className="relative flex h-5 items-center justify-center">
              <span aria-hidden="true" className={`flex items-center justify-center ${last ? "scale-125" : ""}`}>{last && s.status === "person" ? <span className="ring-in h-3 w-3 rounded-full bg-green outline-2 outline-offset-2 outline-green/50" /> : ICON[s.status]}</span>
              <span className="sr-only">{STATUS_TEXT[s.status]}: </span>
            </span>
            <span className="num pt-0.5 text-muted">{String(i + 1).padStart(2, "0")}</span>
            <div className="min-w-0">
              <button type="button" aria-expanded={!!body && expanded} aria-controls={`ar-step-${i}`} disabled={!body}
                onClick={() => setOpen((o) => ({ ...o, [i]: !expanded }))}
                className={`-mx-1.5 flex max-w-full items-center gap-1.5 px-1.5 text-left break-words hover:bg-line disabled:hover:bg-transparent ${last ? "text-[15px] font-semibold text-green" : "font-medium"} ${active && !last ? "text-ink" : ""}`}>
                {body && <span aria-hidden="true" className={`text-[10px] text-muted transition-transform duration-200 motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}>▶</span>}
                <span>{s.title}</span>{s.status === "person" && <span className="pill pending ml-1">needs a person</span>}
              </button>
              {body && expanded && (
                <div id={`ar-step-${i}`} className="rise-in">
                  {s.result && <div className="text-muted">{s.result}</div>}
                  {i === 6 && draft && <MobileMore clamp="max-md:max-h-40"><p className="mt-1 whitespace-pre-wrap border-l-2 border-line pl-3 text-ink">{draft}</p></MobileMore>}
                  {i === 7 && ticks.length > 0 && <span className="mt-1 flex flex-wrap gap-1 max-md:gap-1.5">{ticks.map((t, k) => <span key={k} className={`pill num ${t.ok ? "ok" : "missing"}`}>{t.text} <span aria-hidden="true">{t.ok ? "✓" : "✕"}</span><span className="sr-only">{t.ok ? "matches" : "does not match"}</span></span>)}</span>}
                </div>
              )}
              {last && s.status === "person" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {["approve", "edit", "hold"].map((a) => <button key={a} onClick={() => decide(a)} disabled={gate === "Saving…"} aria-label={`${a[0].toUpperCase()}${a.slice(1)} Steamline deal`} className={a === "approve" ? "btn-light" : "btn-ghost"}>{a[0].toUpperCase() + a.slice(1)}</button>)}
                </div>
              )}
            </div>
            <span className="flex flex-col items-end gap-0.5 text-xs text-muted">
              {s.evidence !== undefined && <span className="num text-[10px]">{s.evidence} evidence</span>}
              <a href={`#${s.to}`} aria-label={`View ${s.title}`} onClick={(e) => { e.preventDefault(); document.getElementById(s.to)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }} className="pill hover:text-ink">view</a>
            </span>
          </li>
          );
        })}
      </ol>
    </section>
  );
}
