// Upload screen read model (#210): what each client's files are, which were read and which could not be.
// Built from the client manifest (samples/<firm>/clients/<id>/client.json) and the case inbox the engine wrote.
export interface ReadFile { file: string; kind: string; parser?: string; records?: number }
export interface Unread { file: string; reason: string }
export interface ClientFiles { id: string; name: string; read: ReadFile[]; unread: Unread[]; error?: string; foreign?: string[] }
type Inbox = { imported?: ReadFile[]; duplicates?: Unread[]; needs_person?: Unread[] };
type Manifest = { schemaVersion?: number; id?: string; name?: string; evidence?: { kind: string; path: string; parser?: string }[] };

/** Every `{file}` a case's figures and evidence cite, so the count covers files a check read outside the manifest. */
export function citedFiles(raw: unknown): string[] {
  const out = new Set<string>();
  JSON.stringify(raw ?? null, (_k, v) => (v && typeof v === "object" && typeof v.file === "string" && out.add(v.file), v));
  return [...out];
}

// Manifest paths are relative to the firm root and sources to its pack/, so drop the prefix to compare them.
export function clientFiles(m: Manifest, inbox: Inbox = {}, cited: string[] = []): ClientFiles {
  const id = String(m.id ?? "unknown");
  const name = String(m.name ?? id);
  if (m.schemaVersion !== 1) return { id, name, read: [], unread: [], error: `client.json schemaVersion ${String(m.schemaVersion)}, expected 1` };
  const read: ReadFile[] = (m.evidence ?? []).map((e) => ({ file: e.path.replace(/^pack\//, ""), kind: e.kind, parser: e.parser }));
  const unread = [...(inbox.needs_person ?? []), ...(inbox.duplicates ?? [])];
  const seen = (file: string) => read.some((r) => r.file === file) || unread.some((u) => u.file === file);
  for (const f of inbox.imported ?? []) if (!seen(f.file)) read.push(f);
  for (const file of cited) if (!seen(file)) read.push({ file, kind: "cited" });
  return { id, name, read, unread };
}
