// Upload screen read model (#210): what each client's files are, which were read and which could not be.
// Built from the client manifest (samples/<firm>/clients/<id>/client.json) and the case inbox the engine wrote.
export interface ReadFile { file: string; kind: string; parser?: string; records?: number }
export interface Unread { file: string; reason: string }
export interface ClientFiles { id: string; name: string; read: ReadFile[]; unread: Unread[]; error?: string }
type Inbox = { imported?: ReadFile[]; duplicates?: Unread[]; needs_person?: Unread[] };
type Manifest = { schemaVersion?: number; id?: string; name?: string; evidence?: { kind: string; path: string; parser?: string }[] };

export function clientFiles(m: Manifest, inbox: Inbox = {}): ClientFiles {
  const id = String(m.id ?? "unknown");
  const name = String(m.name ?? id);
  if (m.schemaVersion !== 1) return { id, name, read: [], unread: [], error: `client.json schemaVersion ${String(m.schemaVersion)}, expected 1` };
  const read: ReadFile[] = (m.evidence ?? []).map((e) => ({ file: e.path, kind: e.kind, parser: e.parser }));
  for (const f of inbox.imported ?? []) if (!read.some((r) => r.file === f.file)) read.push(f);
  return { id, name, read, unread: [...(inbox.needs_person ?? []), ...(inbox.duplicates ?? [])] };
}
