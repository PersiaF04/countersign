"use client";
// Web upload consumer for POST /api/intake (#330, contract in docs/api.md and web/lib/intake.ts).
// Every stored item needs reviewer action; nothing is auto-approved.
import { useEffect, useState } from "react";

import type { Source } from "../lib/deal";
import { REVIEWER } from "../lib/firm";
import { fileType, INBOX, MAX_BYTES, sanitiseName, TYPES, type BankLine, type IntakeRead, type IntakeResponse } from "../lib/intake";
import { gbp } from "../lib/scenario";
import { sourceUrl } from "../lib/sourceLink";
import Button from "./Button";
import { decide, type Action, type Done } from "./IntakeProposals";

type Open = (d: { title: string; sources: Source[]; display?: string }) => void;
type Entry = { key: string; name: string; res?: IntakeResponse; error?: string };
type Props = { client?: string; clients?: { id: string; name: string }[]; open?: Open; saved?: Record<string, Done>; busy?: boolean; onDecide?: (id: string, action: Action, label: string) => void };

const ACCEPT = TYPES.map((t) => `.${t}`).join(",");
const RECEIPT_TYPES = new Set(["jpg", "jpeg", "png", "heic", "pdf"]);
const isSource = (v: unknown): v is Source => !!v && typeof v === "object" && typeof (v as Source).file === "string";
// The first citation that opens somewhere: a payment in both a statement and the Xero sync keeps the CSV
// reference in `source` and both in `sources` (#549), so the Xero one carries the link.
const lineSource = (l: BankLine): Source | null =>
  [...(Array.isArray(l.sources) ? l.sources : []), l.source].filter(isSource).find((s) => sourceUrl(s) != null) ?? (isSource(l.source) ? l.source : null);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "line";
// Must fit /api/decisions ITEM regex: receipt:[\w.-]+
const decisionKey = (id: string, line: BankLine) => `${id}.${line.date}.${line.pence}.${slug(line.payee)}`;
const storeKey = (client?: string) => `countersign.intake.${client ?? "_all"}`;

// FileReader works in both browsers and jsdom (where Blob.arrayBuffer is absent).
const readHead = (f: File) => new Promise<Uint8Array>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
  r.onerror = () => fail(r.error ?? new Error("read failed"));
  r.readAsArrayBuffer(f.slice(0, 16));
});

async function readReceipt(f: File, supplier: string): Promise<IntakeRead | undefined> {
  const form = new FormData();
  form.set("file", f, sanitiseName(f.name));
  const res = await fetch("/api/receipt-read", { method: "POST", body: form }).catch(() => null);
  if (!res?.ok) return undefined;
  const j = (await res.json().catch(() => null)) as { amount_pence?: unknown; date?: unknown; replayed?: unknown } | null;
  if (!j || j.replayed || typeof j.amount_pence !== "number" || j.amount_pence <= 0) return undefined;
  return { amount_pence: j.amount_pence, date: typeof j.date === "string" ? j.date : null, supplier, replayed: false };
}

export async function submitIntake(f: File, opts: { client?: string; supplier?: string }): Promise<{ ok: true; data: IntakeResponse } | { ok: false; error: string }> {
  if (f.size === 0) return { ok: false, error: "File is empty." };
  if (f.size > MAX_BYTES) return { ok: false, error: "File is over 10 MB." };
  const name = sanitiseName(f.name);
  const kind = fileType(name, await readHead(f).catch(() => new Uint8Array()));
  if (!kind) return { ok: false, error: "File type not allowed (use jpg, png, heic, pdf, eml or csv)." };

  const supplier = (opts.supplier ?? "").trim();
  const read = RECEIPT_TYPES.has(kind) && supplier ? await readReceipt(f, supplier) : undefined;
  const form = new FormData();
  form.set("file", f, name);
  form.set("channel", "upload");
  if (opts.client) form.set("client", opts.client);
  form.set("sender", REVIEWER);
  form.set("received_at", new Date().toISOString());
  if (read) form.set("read", JSON.stringify(read));

  const res = await fetch("/api/intake", { method: "POST", body: form }).catch(() => null);
  if (!res) return { ok: false, error: "Couldn't reach /api/intake. Nothing was stored." };
  if (res.status === 404) return { ok: false, error: "Intake route not live yet (/api/intake returned 404). Nothing was stored." };
  const body = (await res.json().catch(() => null)) as (IntakeResponse & { error?: string }) | null;
  if (!res.ok) {
    const fallback = res.status === 401 || res.status === 403 ? "Sign in with upload permission to send files."
      : res.status === 413 ? "File is over 10 MB." : res.status === 415 ? "File type not allowed."
      : res.status === 503 ? "Intake engine is not available here." : `Upload failed (${res.status}).`;
    return { ok: false, error: body?.error ?? fallback };
  }
  return body ? { ok: true, data: body } : { ok: false, error: "Intake returned an empty response." };
}

export default function ReceiptUpload({ client, clients, open, saved, busy, onDecide }: Props) {
  const [pickedClient, setPickedClient] = useState("");
  const [supplier, setSupplier] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [localSaved, setLocalSaved] = useState<Record<string, Done>>({});
  const [localBusy, setLocalBusy] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storeKey(client));
      if (raw) setEntries(JSON.parse(raw) as Entry[]);
    } catch { /* private mode */ }
  }, [client]);

  const isBusy = !!busy || localBusy;
  async function onPick(f: File | undefined) {
    if (!f) return;
    setSending(f.name);
    const out = await submitIntake(f, { client: client ?? (pickedClient || undefined), supplier });
    setEntries((prev) => {
      const next = [{ key: `${Date.now()}-${f.name}`, name: f.name, ...(out.ok ? { res: out.data } : { error: out.error }) }, ...prev];
      try { sessionStorage.setItem(storeKey(client), JSON.stringify(next.filter((x) => x.res))); } catch { /* private mode */ }
      return next;
    });
    setSending(null);
  }
  async function act(id: string, action: Action, label: string) {
    if (onDecide) return onDecide(id, action, label);
    setLocalBusy(true);
    const d = await decide(id, action);
    setLocalSaved((m) => ({ ...m, [id]: d }));
    setLocalBusy(false);
  }

  return (
    <section aria-labelledby="receipt-upload-head" className="on-dark card flex min-w-0 flex-col gap-3">
      <div>
        <h2 id="receipt-upload-head" className="card-title">Upload a receipt</h2>
        <p className="mt-1 text-caption text-muted max-md:text-body">
          Posts to <span className="font-mono">/api/intake</span> for your review. Matches are proposed only — nothing is auto-approved.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {!client && clients && clients.length > 0 && (
          <label className="flex min-w-0 flex-col gap-1 text-caption text-muted">Client
            <select value={pickedClient} onChange={(e) => setPickedClient(e.target.value)}
              className="min-h-11 rounded-button border border-line bg-transparent px-2 text-body text-ink">
              <option value="">Unrouted ({INBOX})</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-caption text-muted">Supplier (needed to propose a match)
          <input type="text" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Supplier name"
            className="min-h-11 rounded-button border border-line bg-transparent px-2 text-body text-ink placeholder:text-muted" />
        </label>
        <label className="btn-ghost min-h-11 cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
          {sending ? "Sending…" : "Upload receipt"}
          <input type="file" accept={ACCEPT} disabled={!!sending} className="sr-only"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onPick(f); }} />
        </label>
      </div>
      <p role="status" aria-live="polite" className="text-caption text-muted empty:hidden">{sending ? `Checking and sending ${sending}…` : ""}</p>
      {entries.length > 0 && (
        <ul className="divide-y divide-line">
          {entries.map((e) => {
            const r = e.res, m = r?.proposal?.match, keyId = r && m ? decisionKey(r.id, m.bank_line) : r?.id;
            const d = keyId ? (saved?.[keyId] ?? localSaved[keyId]) : undefined;
            const src = m ? lineSource(m.bank_line) : null, href = src ? sourceUrl(src) : null;
            return (
              <li key={e.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 flex-1 basis-56">
                  <div className="break-all text-body font-semibold text-ink">{e.name}</div>
                  {e.error && <p role="alert" className="text-caption text-alert max-md:text-body">{e.error}</p>}
                  {r?.duplicate && <p className="text-caption text-muted max-md:text-body"><span className="pill mr-1">Already on file</span>Not stored twice (<span className="font-mono">{r.stored.path}</span>).</p>}
                  {r && m && (
                    <p className="mt-1 text-caption text-muted max-md:text-body">
                      <span className="pill info mr-1">Proposed match: needs your review</span>
                      <span className={`pill ${m.confidence === "high" ? "ok" : "info"} mr-1`}>{m.confidence === "high" ? "High" : "Medium"} confidence</span>
                      {m.bank_line.date} · {m.bank_line.payee} — {m.reason}
                    </p>
                  )}
                  {r && !r.duplicate && !m && (
                    <p className="mt-1 text-caption text-muted max-md:text-body">
                      <span className="pill pending mr-1">Needs your review</span>
                      {r.proposal?.client === INBOX ? `Stored unrouted in ${INBOX} — needs client routing and review.`
                        : r.proposal ? `Stored in ${r.proposal.client} (${r.proposal.kind}) — no bank line matched yet.` : "Stored for review."}
                    </p>
                  )}
                </div>
                {r && m && (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {src && open ? (
                      <button aria-haspopup="dialog" onClick={() => open({ title: `Statement line: ${m.bank_line.payee}`, sources: [src], display: gbp(m.bank_line.pence) })}
                        className="num rounded-button px-2 py-1 text-body-lg font-semibold underline decoration-dotted underline-offset-2 hover:bg-ground max-md:min-h-11">{gbp(m.bank_line.pence)}</button>
                    ) : href ? (
                      <a href={href} target="_blank" rel="noreferrer" className="num text-body-lg font-semibold underline decoration-dotted underline-offset-2 hover:text-ink">{gbp(m.bank_line.pence)}</a>
                    ) : <span className="num text-body-lg font-semibold">{gbp(m.bank_line.pence)}</span>}
                    {d?.ok ? <span className={`pill ${d.action !== "reject" ? "ok" : "missing"} whitespace-normal`}>{d.action === "reject" ? "Rejected" : "Approved"}: {d.text}</span> : (
                      <>
                        {d && <span className="pill missing whitespace-normal">{d.text}</span>}
                        <Button reason={isBusy ? "Saving the last decision" : undefined} onClick={() => void act(keyId!, "reject", m.bank_line.payee)} aria-label={`Reject proposed match ${m.bank_line.payee} ${gbp(m.bank_line.pence)}`}>Reject</Button>
                        <Button reason={isBusy ? "Saving the last decision" : undefined} onClick={() => void act(keyId!, "approve", m.bank_line.payee)} aria-label={`Approve proposed match ${m.bank_line.payee} ${gbp(m.bank_line.pence)}`}>Approve</Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
