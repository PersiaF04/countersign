"use client";

// 'I called them, release the hold' (#479): a signed-in reviewer or owner releases a held bank_change catch
// by naming the number they called and what was said. The route checks the number against the payee's number
// on file; a preparer or sign-in off gets 403, so the control only renders for a role that may countersign.
import { useEffect, useState } from "react";
import { can, type SessionResponse } from "../lib/auth/types";
import { clientDataUrl } from "../lib/clientData";
import type { EngineCatch } from "../lib/catches";

export default function ReleaseHold({ catchId, client, supplier, knownPhone, newAccount, onReleased }: {
  catchId: string; client: string; supplier: string; knownPhone?: string | null; newAccount?: string | null; onReleased: (at: string) => void;
}) {
  const [allowed, setAllowed] = useState(false);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [live, setLive] = useState<EngineCatch | null>(null);
  useEffect(() => {
    fetch("/api/auth/session").then((r) => (r.ok ? r.json() : null)).then((j: SessionResponse | null) => {
      setAllowed(!!j && "user" in j && can(j.user.role, "countersign"));
    }).catch(() => {});
  }, []);
  // The bundled catch can be older than the output the route checks; fetch the live one so a 409 is real (#496).
  useEffect(() => {
    fetch(clientDataUrl(client, "catches")).then(async (r) => {
      if (!r.ok) { await r.body?.cancel(); return null; }
      return r.json();
    })
      .then((list: EngineCatch[] | null) => setLive(list?.find((x) => x.id === catchId) ?? null)).catch(() => {});
  }, [client, catchId]);
  const phoneOnFile = live?.known_phone ?? knownPhone;
  const account = live ? (live.new_account ?? null) : (newAccount ?? null);
  if (!allowed) return null;
  const release = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/decisions", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "bank_change.released", catch_id: catchId, client_id: client, phone_called: phone.trim(), note: note.trim(), new_account: account }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErr(r.status === 409 ? "These details changed since you opened the case. Reload before releasing." : j?.error ?? `The hold was not released (${r.status})`); return; }
      // persisted:false means the engine never sees the release, so the hold stands: show the reason, keep the catch.
      if (!j?.persisted) { setErr(j?.error ?? "Recorded but not passed to the engine: the hold stays on its next run"); return; }
      onReleased(new Date().toISOString());
    } catch {
      setErr("The release could not be sent");
    } finally {
      setBusy(false);
    }
  };
  if (!open) return <button type="button" className="btn-text" onClick={() => setOpen(true)}>I called them, release the hold</button>;
  return (
    <div className="mt-2 flex min-w-0 flex-col gap-2 rounded-card border border-line p-3">
      <p className="text-caption text-muted">Release only if you called {supplier} on the number on file{phoneOnFile ? ` (${phoneOnFile})` : ""}{account ? ` and they confirmed the details ${account}` : " and they confirmed the change"}.</p>
      <label className="flex flex-col gap-1 text-caption text-muted">The number you called
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off"
          className="min-h-11 rounded-button border border-line bg-transparent px-2 text-body text-ink" />
      </label>
      <label className="flex flex-col gap-1 text-caption text-muted">What they confirmed
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
          className="min-h-11 rounded-button border border-line bg-transparent px-2 text-body text-ink" />
      </label>
      {err && <p role="alert" className="text-caption text-alert">{err}</p>}
      <div className="flex items-center gap-3">
        <button type="button" className="btn-light min-h-11!" disabled={busy || !phone.trim() || !note.trim()} onClick={release}>
          {busy ? "Releasing" : "Release the hold"}
        </button>
        <button type="button" className="btn-text" onClick={() => { setOpen(false); setErr(""); }}>Keep the hold</button>
      </div>
    </div>
  );
}
