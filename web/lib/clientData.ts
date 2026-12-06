// GET /api/clients/:client/:file contract (#496): one client's engine output, read at request time behind guard().
// Prose: docs/api.md. Owned by web/lib (Claude); pages (Devin) fetch through clientDataUrl instead of /data/<client>/.
import type { EngineCatch } from "./catches";
import type { PaymentRunResponse } from "./paymentRuns";

/** Route segment → the file `python -m engine run|payments --out <dir>` writes under `<dir>/<client>/`. */
export const CLIENT_FILES = { catches: "catches.json", "payment-run": "payment_run.json", "tax-pot": "tax_pot.json" } as const;
export type ClientFile = keyof typeof CLIENT_FILES;

/** 200 bodies. tax_pot.json is passed through as the engine wrote it (engine/CONTRACT.md; TaxPotData in the UI). */
export interface ClientData { catches: EngineCatch[]; "payment-run": PaymentRunResponse; "tax-pot": unknown }

export const isClientFile = (s: string): s is ClientFile => Object.hasOwn(CLIENT_FILES, s);
/** A client id the route accepts: the folder name under `<firm>/clients/`. */
export const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const clientDataUrl = (client: string, file: ClientFile) => `/api/clients/${encodeURIComponent(client)}/${file}`;

/**
 * Each client's engine catches from GET /api/clients/:client/catches, keyed by client id: the `engine` argument of
 * clientCatches() and spottedNotAsked() in ./catches (#496). A 404 (the engine hasn't run for that client) leaves the
 * client out, so its case alerts show instead. Any other failure throws: hiding a hold because a fetch failed would
 * read as "nothing spotted", so the page must show the error.
 */
export async function fetchEngineCatches(clients: string[], get: typeof fetch = fetch): Promise<Record<string, EngineCatch[]>> {
  const ids = [...new Set(clients)].filter((c) => CLIENT_ID.test(c));
  const got = await Promise.all(ids.map(async (id) => {
    const res = await get(clientDataUrl(id, "catches"), { cache: "no-store" });
    // The body must be consumed or cancelled: an unread response stays in-flight in the browser.
    if (res.status === 404) { await res.body?.cancel(); return null; }
    if (!res.ok) { await res.body?.cancel(); throw new Error(`catches for ${id}: ${res.status}`); }
    return [id, (await res.json()) as EngineCatch[]] as const;
  }));
  return Object.fromEntries(got.filter((x) => x !== null));
}
