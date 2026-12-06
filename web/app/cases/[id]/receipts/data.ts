// The receipts JSON is bundled through the case manifest, so the tab can render rows on first paint
// instead of skeleton-then-content (a real layout shift on deep links). The intake sidecar is read
// alongside it at build time; the tab still revalidates both on the client.
import { readFileSync } from "fs";
import path from "path";

import type { Proposal } from "../../../../components/IntakeProposals";
import type { Receipts } from "../../../../components/ReceiptsTab";
import { CASE_FILES, MANIFEST } from "../../../../lib/caseManifest";

export function receiptsData(clientId: string): { data: Receipts; proposals: Proposal[] } | null {
  const file = MANIFEST.cases.find((m) => m.id === `${clientId}-receipts-chase`)?.file;
  const data = file ? (CASE_FILES[file] as Receipts | undefined) : null;
  if (!data) return null;
  let proposals: Proposal[] = [];
  if (data.intake)
    try {
      proposals = (JSON.parse(readFileSync(path.join(process.cwd(), "public/data", data.intake), "utf8")) as { proposals?: Proposal[] }).proposals ?? [];
    } catch { /* the tab refetches it on the client */ }
  return { data, proposals };
}
