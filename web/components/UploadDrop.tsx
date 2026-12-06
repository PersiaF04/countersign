"use client";
// Files a reviewer picks are read in this browser only (#210): no server storage yet (#339), so nothing persists but a
// column mapping, kept in localStorage per header set. Layout detection mirrors engine/bank_profiles.py detect_file().
import { useState } from "react";

export interface Profile { id: string; match: string[]; skip_rows?: number }
type Picked = { name: string; profile?: string; rows?: number; headers?: string[]; reason?: string };
const FIELDS = [["date", "Date"], ["description", "Description"], ["amount", "Amount or money out"], ["credit", "Money in (if separate)"]] as const;
type Mapping = Partial<Record<(typeof FIELDS)[number][0], string>>;

const cells = (line: string) => {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && quoted && line[i + 1] === '"') { cur += ch; i++; } else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  return [...out, cur.trim()];
};
const key = (headers: string[]) => `countersign.mapping.${[...headers].sort().join("|")}`;
const SKIP: [RegExp, string][] = [
  [/\.pdf$/i, "PDF statement: the engine reads these, the browser doesn't yet"],
  [/\.xlsx?$/i, "spreadsheet: the engine reads these, the browser doesn't yet"],
  [/\.(txt|zip)$/i, "chat export: the engine reads these, the browser doesn't yet"],
  [/\.(jpe?g|png|heic)$/i, "photo: no receipt reader yet"],
];

// UTF-8 first, then Windows-1252 like the engine's header read, so a bank's own column names survive.
const textOf = (f: File) => new Promise<ArrayBuffer>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(r.result as ArrayBuffer);
  r.onerror = () => fail(r.error ?? new Error("read failed"));
  r.readAsArrayBuffer(f);
}).then((buf) => {
  const [a, b] = new Uint8Array(buf);
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) return null; // UTF-16: the engine can't read it either
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } });

export async function readFile(f: File, profiles: Profile[]): Promise<Picked> {
  if (!/\.csv$/i.test(f.name)) return { name: f.name, reason: SKIP.find(([re]) => re.test(f.name))?.[1] ?? `no reader for this file type yet` };
  let text: string;
  try {
    const raw = await textOf(f);
    if (raw === null) return { name: f.name, reason: "UTF-16 text: save it as a UTF-8 CSV, the engine reads UTF-8 and Windows-1252" };
    text = raw.replace(/^\uFEFF/, "");
  } catch (e) { return { name: f.name, reason: `couldn't open it: ${(e as Error).message}` }; }
  const lines = text.split(/\r?\n/);
  if (!lines.some((l) => l.trim())) return { name: f.name, reason: "the file is empty" };
  const fits = profiles.filter((p) => { const h = new Set(cells(lines[p.skip_rows ?? 0] ?? "")); return p.match.every((m) => h.has(m)); });
  const best = fits.sort((a, b) => b.match.length - a.match.length)[0];
  const at = best ? best.skip_rows ?? 0 : lines.findIndex((l) => l.trim());
  const rows = lines.slice(at + 1).filter((l) => l.trim()).length;
  return best ? { name: f.name, profile: best.id, rows } : { name: f.name, rows, headers: cells(lines[at]) };
}

function MapColumns({ headers }: { headers: string[] }) {
  const [map, setMap] = useState<Mapping>(() => { try { return JSON.parse(localStorage.getItem(key(headers)) ?? "{}"); } catch { return {}; } });
  const set = (f: keyof Mapping, v: string) => {
    const next = { ...map, [f]: v || undefined };
    setMap(next);
    try { localStorage.setItem(key(headers), JSON.stringify(next)); } catch { /* private mode: mapping lasts this page only */ }
  };
  const done = map.date && map.description && map.amount;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption text-muted">No saved mapping fits these columns: {headers.join(", ")}. Say which column is which, once per bank.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {FIELDS.map(([f, label]) => (
          <label key={f} className="flex flex-col gap-1 text-caption text-muted">{label}
            <select value={map[f] ?? ""} onChange={(e) => set(f, e.target.value)} className="min-h-11 rounded-button border border-line bg-transparent px-2 text-body text-ink">
              <option value="">Not in this file</option>
              {headers.map((h, i) => <option key={i} value={h}>{h}</option>)}
            </select>
          </label>
        ))}
      </div>
      <p role="status" className="text-caption text-muted">{done
        ? "Mapped. Remembered in this browser only: the engine can't read this file until storage (#339) saves the mapping for this bank."
        : "Pick date, description and amount to finish the mapping."}</p>
    </div>
  );
}

export default function UploadDrop({ profiles }: { profiles: Profile[] }) {
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(0);
  const pick = async (files: File[]) => {
    setBusy(files.length);
    setPicked(await Promise.all(files.map((f) => readFile(f, profiles))));
    setBusy(0);
  };
  const read = picked.filter((p) => !p.reason).length;
  // One mapping form per header set, so two forms never overwrite each other's saved mapping.
  const twin = (i: number) => picked.findIndex((q) => q.headers && key(q.headers) === key(picked[i].headers ?? []));
  return (
    <section aria-labelledby="up-add" className="on-dark card flex min-w-0 flex-col gap-3">
      <h2 id="up-add" className="card-title">Check files in this browser</h2>
      <p className="text-body text-muted">Nothing is uploaded or stored yet (#339). Files you pick are read here only, and reloading the page clears them.</p>
      <label className="btn-light primary-action self-start has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
        Choose files
        <input type="file" multiple className="sr-only" onChange={(e) => pick([...(e.target.files ?? [])])} />
      </label>
      <p role="status" className="text-caption text-muted">{busy ? `Reading ${busy} ${busy === 1 ? "file" : "files"}…`
        : picked.length ? `Read ${read} of ${picked.length} ${picked.length === 1 ? "file" : "files"}` : ""}</p>
      {!busy && picked.length > 0 && (
        <ul className="flex flex-col">
          {picked.map((p, i) => (
            <li key={`${p.name}-${i}`} className="flex min-w-0 flex-col gap-1 border-b border-line py-2 last:border-b-0">
              <span className="break-all text-body text-ink">{p.name}</span>
              {p.reason ? <span className="text-caption text-alert">Couldn&apos;t read: {p.reason}</span>
                : p.profile ? <span className="num text-caption text-muted">Bank CSV, {p.profile} layout, {p.rows} {p.rows === 1 ? "line" : "lines"}</span>
                : twin(i) < i ? <span className="text-caption text-muted">Same columns as {picked[twin(i)].name}: map them once, above.</span>
                : <MapColumns headers={p.headers ?? []} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
