// The case store port: callers read cases through it and never see where they live.
// Tenancy is enforced here: every read names a firm, and other firms' cases are invisible.
// No imports, so it runs in the browser (ReviewQueue is a client component) and under node:test.

export const CASE_SCHEMA_VERSION = 1;

/** One line of web/public/data/cases/index.json. `file` is relative to the manifest. */
export interface CaseEntry { id: string; firmId: string; file: string; kind: string }
export interface CaseManifest { schemaVersion: number; cases: CaseEntry[] }
/** A case document as the engine wrote it, with its manifest entry. */
export interface StoredCase extends CaseEntry { data: unknown }

export interface CaseStore {
  list(firmId: string): StoredCase[];
  get(firmId: string, id: string): StoredCase | undefined;
}

/**
 * File adapter: reads the manifest, then each case file through `load`.
 * The app passes the generated registry (lib/caseManifest.ts); tests pass node fs.
 */
export function fileCaseStore(manifest: CaseManifest, load: (file: string) => unknown): CaseStore {
  if (manifest.schemaVersion !== CASE_SCHEMA_VERSION) {
    throw new Error(`cases/index.json has schemaVersion ${manifest.schemaVersion}; this build reads ${CASE_SCHEMA_VERSION}`);
  }
  const all = manifest.cases.map((e) => ({ ...e, data: load(e.file) }));
  for (const c of all) if (c.data === undefined) throw new Error(`case ${c.id}: no file ${c.file}`);
  return {
    list: (firmId) => all.filter((c) => c.firmId === firmId),
    get: (firmId, id) => all.find((c) => c.firmId === firmId && c.id === id),
  };
}
