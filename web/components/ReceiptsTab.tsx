"use client";

import { useEffect, useRef, useState } from "react";

import type { Figure, Source } from "../lib/deal";
import { firm, type Firm } from "../lib/firm";
import { readEvents, record } from "../lib/notifications";
import { Crossfade } from "../lib/motion";
import Button from "./Button";
import { CardSkeleton, EmptyState } from "./States";
import { queueWithUndo, showToast } from "../lib/toast";
import IntakeProposals, { decide, type Action, type Proposal } from "./IntakeProposals";
import ReceiptUpload from "./ReceiptUpload";

// Shape from engine/CONTRACT.md (receipts.json).
type Status = "ready" | "missing" | "explained" | "approved";
type Item = {
  id: string;
  supplier: string;
  date: string;
  channel: "bank" | "card";
  amount: Figure;
  status: Status;
  receipt?: { file: string; read?: { source?: Source } & Record<string, unknown> } | null;
  asked?: { who: string; when: string; channel: string };
  intake?: {
    asked: { who: string; when: string; channel: string; source: Source };
    received: { via: string; when: string | null; source: Source } | null;
    matched: boolean;
    approved: boolean;
  };
};
type Unmatched = { name: string; source: Source; why: string };
export type Receipts = { client?: string; items: Item[]; checks?: Record<string, [number, number]>; intake?: string; received_unmatched?: Unmatched[] };
type Saved = { ok: boolean; text: string; action?: string };
type Open = (d: { title: string; sources: Source[]; how?: string; display?: string }) => void;

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const CHANNEL: Record<string, string> = { email: "Email", whatsapp: "WhatsApp", telegram: "Telegram", folder: "Client folder" };
// Every intake step is read from the client's saved files; each channel says whether it is connected live.
export function channelState(c: string, f: Firm = firm): string {
  if (c === "email") return f.email.inbound?.status === "connected" ? `inbox ${f.email.inbound.address} connected` : f.email.inbound?.status === "failing" ? "inbox failing" : "inbox not connected";
  if (c === "folder") return "files in the client's folder";
  return f.channels.includes(c) ? "receipts not read live yet" : "not connected";
}

// The engine's chase steps for one item; each step with evidence opens its source.
// The receipt itself (photo or PDF), plus where it was sent when that is another file (the chat line).
const receiptSources = (r: NonNullable<Item["receipt"]>): Source[] => {
  const src = r.read?.source;
  return !src ? [{ file: r.file }] : src.file === r.file ? [src] : [{ file: r.file }, src];
};

function Intake({ i, approved, open }: { i: Item; approved: boolean; open: Open }) {
  const { asked: a, received: got, matched } = i.intake!;
  const steps: [string, boolean, Source?][] = [
    [`Asked by ${a.who} ${fmtDate(a.when)} (${a.channel})`, true, a.source],
    [got ? `Received via ${got.via}${got.when ? ` ${fmtDate(got.when)}` : ""}` : "Not received", !!got, got?.source],
    [matched ? "Matches the statement" : "Not matched", matched],
    [approved ? "Approved" : "Not approved", approved],
  ];
  return (
    <ol aria-label={`Intake for ${i.supplier}`} className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-caption max-md:text-body">
      {steps.map(([label, done, src]) => (
        <li key={label} className={done ? "text-green" : "text-muted"}>
          <span aria-hidden="true">{done ? "✓ " : "○ "}</span>
          {src ? (
            <button aria-haspopup="dialog" onClick={() => open({ title: label, sources: [src] })} className="underline decoration-dotted underline-offset-2 hover:text-ink">{label}</button>
          ) : label}
          <span className="sr-only">{done ? " (done)" : " (not yet)"}</span>
        </li>
      ))}
    </ol>
  );
}

export default function ReceiptsTab({ open, url = "/data/receipts.json", initial = null, initialProposals = [] }: { open: Open; url?: string; initial?: Receipts | null; initialProposals?: Proposal[] }) {
  // `initial` is the same file the fetch reads, inlined by the page so a deep-linked view renders rows
  // on first paint instead of skeleton-then-content (a real layout shift). The fetch still revalidates.
  const [data, setData] = useState<Receipts | null>(initial);
  const [state, setState] = useState<"loading" | "absent" | "ok">(initial ? "ok" : "loading");
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [proposals, setProposals] = useState<Proposal[]>(initialProposals);
  const readyHead = useRef<HTMLHeadingElement>(null);
  const pending = useRef<(() => void) | null>(null);
  // Leaving the tab drops the approval state, so a send after unmount would let the same receipt be approved twice.
  useEffect(() => () => pending.current?.(), []);
  // Approvals saved earlier in this tab (another case or a revisit) stay approved, so they can't be sent twice.
  useEffect(() => {
    const prior: Record<string, Saved> = {};
    for (const e of readEvents())
      if (e.kind === "decision" && e.item.startsWith("receipt:") && e.saved.startsWith("Saved")) prior[e.item.slice(8)] ??= { ok: true, text: e.saved, action: e.action };
    setSaved((m) => ({ ...prior, ...m }));
  }, []);

  useEffect(() => {
    fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: Receipts) => { setData(j); setState("ok"); })
      // With bundled data on screen, a failed revalidation keeps it rather than dropping to the error card.
      .catch(() => { if (!initial) setState("absent"); });
  }, [url, initial]);
  useEffect(() => {
    if (!data?.intake) return;
    fetch(new URL(data.intake, new URL(url, "https://x/")).pathname, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { proposals: Proposal[] }) => setProposals(j.proposals ?? []))
      // A failed revalidation keeps the bundled rows rather than wiping them mid-view.
      .catch(() => { if (!initial) setProposals([]); });
  }, [data, url, initial]);

  async function run(ids: string[], action: Action, name: string) {
    setBusy(true);
    let ok = 0;
    let last = "";
    for (const id of ids) {
      const s = await decide(id, action);
      if (s.ok) ok++;
      last = s.text;
      setSaved((m) => ({ ...m, [id]: s }));
      setSaid(`Receipt ${name}: ${s.text}`);
      record({ kind: "decision", item: `receipt:${id}`, action, saved: s.text, at: new Date().toISOString() });
    }
    setBusy(false);
    showToast({ text: ids.length === 1 ? `Receipt ${name}: ${last}` : `${ok} of ${ids.length} receipts saved`, tone: ok === ids.length ? "ok" : "pending" });
    // The approved row's button unmounts; keep keyboard focus in the queue instead of dropping to <body>.
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) readyHead.current?.focus(); });
  }

  function queue(ids: string[], action: Action = "approve", name = ids[0]) {
    setBusy(true);
    pending.current = queueWithUndo(ids.length === 1 ? `${action === "reject" ? "Reject" : "Approve"} ${name}` : `Approve all ${ids.length}`, () => { pending.current = null; void run(ids, action, name); }, () => {
      pending.current = null;
      setBusy(false);
      requestAnimationFrame(() => readyHead.current?.focus());
    });
  }

  if (state === "loading")
    return (
      <Crossfade k="loading"><main role="status" className="mx-auto max-w-6xl space-y-3 px-4 py-4 sm:px-6">
        <span className="sr-only">Loading receipts</span>
        <CardSkeleton lines={1} /><CardSkeleton lines={4} /><CardSkeleton lines={2} />
      </main></Crossfade>
    );
  if (state === "absent" || !data)
    return (
      <Crossfade k="absent"><main className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
        <section className="on-dark card">
          <h2 className="card-title">No receipts data — run the engine</h2>
          <p className="mt-1 text-body text-muted"><span className="font-mono">{url.split("/").pop()}</span> has not been built yet. No sample data is shown.</p>
          <code className="mt-3 block rounded-md border border-line px-3 py-2 font-mono text-caption">{url.endsWith("/receipts.json") ? "python -m engine.receipts" : "python -m engine.build"}</code>
        </section>
      </main></Crossfade>
    );

  const items = data.items ?? [];
  if (!items.length && !proposals.length)
    return (
      <Crossfade k="empty"><main className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
        <div className="on-dark card">
          <EmptyState id="receipts-empty" title="No bank lines yet" action={{ label: "Upload bank lines", href: "/upload" }}
            line="Each bank or card payment that needs a receipt is listed here, with where its chase is up to." />
        </div>
      </main></Crossfade>
    );
  // A statement line with an intake proposal is decided there, not twice.
  const proposed = (i: Item) => proposals.some((p) => p.line.date === i.date && p.line.pence === i.amount.pence);
  const ready = items.filter((i) => i.status === "ready" && !saved[i.id] && !proposed(i));
  const missing = items.filter((i) => i.status === "missing");
  const explained = items.filter((i) => i.status === "explained");
  const approved = items.filter((i) => i.status === "approved" || (i.status === "ready" && saved[i.id]));

  const unmatched = data.received_unmatched ?? [];
  const channels = [...new Set([...items.flatMap((i) => [i.intake?.asked.channel, i.intake?.received?.via]), ...proposals.map((p) => p.document.channel)])]
    .filter((c): c is string => !!c);

  const row = (i: Item, action?: React.ReactNode) => (
    <li key={i.id} id={`receipt-${i.id}`} className="aprow scroll-mt-16 sm:flex-nowrap">
      <span className="avatar" aria-hidden="true">{i.supplier.slice(0, 2).toUpperCase()}</span>
      <div className="min-w-0 flex-1 basis-[calc(100%-46px)] sm:basis-auto">
        <div className="text-body font-semibold">{i.supplier}</div>
        <div className="num text-caption text-muted max-md:text-body">
          {fmtDate(i.date)} · {i.channel}
          {!i.intake && i.asked && <> · asked by {i.asked.who} {fmtDate(i.asked.when)} ({i.asked.channel})</>}
        </div>
        {i.intake && <Intake i={i} approved={i.status === "approved" || !!saved[i.id]?.ok} open={open} />}
      </div>
      {i.receipt?.file ? (
        <button aria-haspopup="dialog" aria-label={`Receipt attached: open ${i.supplier} receipt`} onClick={() => open({ title: `Receipt: ${i.supplier}`, sources: receiptSources(i.receipt!) })}
          className="pill ok hover:brightness-125">Receipt attached</button>
      ) : (
        <span className="pill missing"><span className="sr-only">Status: </span>No receipt</span>
      )}
      <button aria-haspopup="dialog" aria-label={`${i.amount.display}: sources for ${i.supplier}`} onClick={() => open({ title: i.amount.label, sources: i.amount.sources, how: i.amount.how, display: i.amount.display })}
        className="num w-28 rounded-button px-2 py-1 text-right max-md:min-h-11 text-body-lg font-semibold hover:bg-ground">
        {i.amount.display}
      </button>
      <div className="min-w-0 flex-1 text-right text-caption sm:w-56 sm:flex-none">{action}</div>
    </li>
  );

  const group = (title: string, list: Item[], render: (i: Item) => React.ReactNode, extra?: React.ReactNode, head?: React.Ref<HTMLHeadingElement>) => (
    <section className="on-dark card">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 ref={head} tabIndex={head ? -1 : undefined} className="card-title">{title} <span className="pill ml-1 align-middle">{list.length}<span className="sr-only"> {list.length === 1 ? "item" : "items"}</span></span></h2>
        {extra}
      </div>
      {list.length === 0 ? <p className="text-body text-muted">None.</p> : <ul className="divide-y divide-line">{list.map(render)}</ul>}
    </section>
  );

  return (
    <Crossfade k="ok"><main className="mx-auto max-w-6xl space-y-3 px-4 py-4 sm:px-6">
      <p className="sr-only" aria-live="polite">{said}</p>
      {data.checks && (
        <p className="num text-caption text-muted">
          {Object.entries(data.checks).map(([k, [x, y]]) => `${k.replace(/_/g, " ")}: ${x}/${y}`).join(" · ")}
        </p>
      )}
      {channels.length > 0 && (
        <p className="text-caption text-muted max-md:text-body">
          Intake read from the client&apos;s saved files, not live: {channels.map((c) => `${CHANNEL[c] ?? c} (${channelState(c)})`).join(" · ")}. <a href="/settings#firm-channels" className="underline underline-offset-2 hover:text-ink">Channels</a>
        </p>
      )}
      {proposals.length > 0 && <IntakeProposals proposals={proposals} saved={saved} busy={busy} open={open} decide={(p, a) => queue([p.match_id], a, p.document.supplier)} />}
      <ReceiptUpload client={data.client} open={open} saved={saved} busy={busy} onDecide={(id, a, label) => queue([id], a, label)} />
      {(ready.length > 0 || !proposals.length) && group("Ready for you", ready,
        (i) => row(i, <Button reason={busy ? "Saving the last approval" : undefined} onClick={() => queue([i.id])} aria-label={`Approve receipt ${i.id} — ${i.amount.display}`}>Approve</Button>),
        ready.length > 0 && (
          <Button kind="primary" reason={busy ? "Saving the last approval" : undefined} onClick={() => queue(ready.map((i) => i.id))} aria-label={`Approve all ${ready.length} ready receipts`}>Approve all</Button>
        ), readyHead)}
      {group("Missing a receipt", missing, (i) => row(i, <span className="pill missing"><span className="sr-only">Status: </span>Still needed</span>))}
      {unmatched.length > 0 && (
        <section className="on-dark card" aria-labelledby="unmatched-head">
          <h2 id="unmatched-head" className="card-title">Received, no queried payment <span className="num ml-1 text-muted">{unmatched.length}</span></h2>
          <ul className="mt-2 divide-y divide-line">
            {unmatched.map((u) => (
              <li key={u.name} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                <button aria-haspopup="dialog" onClick={() => open({ title: `Received: ${u.name}`, sources: [u.source] })}
                  className="min-w-0 break-all text-left text-body underline decoration-dotted underline-offset-2 hover:text-ink max-md:min-h-11">{u.name}</button>
                <span className="text-caption text-muted max-md:text-body">{u.why === "already on file" ? "Already on file" : u.why === "no payment in scope" ? "No payment in the queried period" : u.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {explained.length > 0 && group("Explained, no receipt needed", explained, (i) => row(i, <span className="pill info"><span className="sr-only">Status: </span>Explained</span>))}
      {group("Just approved", approved, (i) =>
        row(i, saved[i.id] ? <span className={`pill ${saved[i.id].ok ? "ok" : "missing"} whitespace-normal`}><span className="sr-only">Status: </span>{saved[i.id].text}</span> : <span className="pill ok"><span className="sr-only">Status: </span>Approved by the engine</span>))}
    </main></Crossfade>
  );
}
