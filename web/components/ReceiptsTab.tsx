"use client";

import { useEffect, useState } from "react";

import type { Figure, Source } from "../lib/deal";

// Shape from engine/CONTRACT.md (receipts.json).
type Status = "ready" | "missing" | "explained" | "approved";
type Item = {
  id: string;
  supplier: string;
  date: string;
  channel: "bank" | "card";
  amount: Figure;
  status: Status;
  receipt?: { file: string; read?: Record<string, unknown> } | null;
  asked?: { who: string; when: string; channel: string };
};
type Receipts = { items: Item[]; checks?: Record<string, [number, number]> };
type Saved = { ok: boolean; text: string };
type Open = (d: { title: string; sources: Source[]; how?: string; display?: string }) => void;

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

async function approve(id: string): Promise<Saved> {
  try {
    const r = await fetch("/api/decisions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ item: `receipt:${id}`, action: "approve", by: "Fiona", at: new Date().toISOString() }),
    });
    const j = await r.json();
    if (j.persisted) return { ok: true, text: `Saved via ${j.via}` };
    return { ok: false, text: j.error ? `Not saved: ${j.error}` : "Not saved: no store configured" };
  } catch {
    return { ok: false, text: "Not saved: request failed" };
  }
}

export default function ReceiptsTab({ open }: { open: Open }) {
  const [data, setData] = useState<Receipts | null>(null);
  const [state, setState] = useState<"loading" | "absent" | "ok">("loading");
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/data/receipts.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: Receipts) => { setData(j); setState("ok"); })
      .catch(() => setState("absent"));
  }, []);

  async function run(ids: string[]) {
    setBusy(true);
    for (const id of ids) {
      const s = await approve(id);
      setSaved((m) => ({ ...m, [id]: s }));
    }
    setBusy(false);
  }

  if (state === "loading") return <p className="p-10 text-muted">Loading receipts…</p>;
  if (state === "absent" || !data)
    return (
      <section className="mx-auto mt-8 max-w-6xl rounded-lg border border-line bg-paper p-6 text-sm text-muted">
        No receipts data yet: <span className="font-mono">receipts.json</span> has not been built by the engine. Nothing is shown rather than sample data.
      </section>
    );

  const items = data.items ?? [];
  const ready = items.filter((i) => i.status === "ready" && !saved[i.id]);
  const missing = items.filter((i) => i.status === "missing");
  const explained = items.filter((i) => i.status === "explained");
  const approved = items.filter((i) => i.status === "approved" || (i.status === "ready" && saved[i.id]));

  const row = (i: Item, action?: React.ReactNode) => (
    <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:flex-nowrap">
      <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
        <div className="font-medium">{i.supplier}</div>
        <div className="num text-sm text-muted">
          {fmtDate(i.date)} · {i.channel}
          {i.asked && <> · asked by {i.asked.who} {fmtDate(i.asked.when)} ({i.asked.channel})</>}
        </div>
      </div>
      {i.receipt?.file ? (
        <button onClick={() => open({ title: `Receipt: ${i.supplier}`, sources: [{ file: i.receipt!.file }] })}
          className="rounded bg-green-soft px-2 py-0.5 text-xs font-medium text-green">Receipt</button>
      ) : (
        <span className="rounded bg-alert-soft px-2 py-0.5 text-xs font-medium text-alert">No receipt</span>
      )}
      <button onClick={() => open({ title: i.amount.label, sources: i.amount.sources, how: i.amount.how, display: i.amount.display })}
        className="num w-28 rounded-md border border-line bg-ground px-3 py-1 text-right font-semibold hover:border-green">
        {i.amount.display}
      </button>
      <div className="min-w-0 flex-1 text-right text-sm sm:w-56 sm:flex-none">{action}</div>
    </li>
  );

  const group = (title: string, list: Item[], render: (i: Item) => React.ReactNode, extra?: React.ReactNode) => (
    <section className="rounded-lg border border-line bg-paper p-4 sm:p-6">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{title} ({list.length})</h2>
        {extra}
      </div>
      {list.length === 0 ? <p className="text-sm text-muted">None.</p> : <ul className="divide-y divide-line">{list.map(render)}</ul>}
    </section>
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
      {data.checks && (
        <p className="num text-sm text-muted">
          {Object.entries(data.checks).map(([k, [x, y]]) => `${k.replace(/_/g, " ")}: ${x}/${y}`).join(" · ")}
        </p>
      )}
      {group("Ready for you", ready,
        (i) => row(i, <button disabled={busy} onClick={() => run([i.id])} className="rounded-md bg-green px-3 py-1 font-medium text-paper hover:opacity-90">Approve</button>),
        ready.length > 0 && (
          <button disabled={busy} onClick={() => run(ready.map((i) => i.id))} className="rounded-md bg-green px-3 py-1 text-sm font-medium text-paper hover:opacity-90">Approve all</button>
        ))}
      {group("Missing a receipt", missing, (i) => row(i, <span className="text-alert">Still needed</span>))}
      {explained.length > 0 && group("Explained, no receipt needed", explained, (i) => row(i, <span className="text-muted">Explained</span>))}
      {group("Just approved", approved, (i) =>
        row(i, saved[i.id] ? <span className={saved[i.id].ok ? "text-green" : "text-alert"}>{saved[i.id].text}</span> : <span className="text-muted">Approved in receipts.json</span>))}
    </main>
  );
}
