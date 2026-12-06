import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import UploadView from "../../components/UploadView";
import Workspace from "../../components/Workspace";
import { CASES } from "../../lib/cases";
import { firm, FIRM_DIR, SAMPLE_DATA_LABEL } from "../../lib/firm";
import { foreignFiles } from "../../lib/sourceLink";
import { citedFiles, clientFiles } from "../../lib/upload";

export const metadata: Metadata = { title: "Client files · Countersign" };

// Read at build time: the loaded firm's client manifests, joined to the inbox each client's case recorded.
const DIR = path.join(process.cwd(), "..", ...FIRM_DIR, "clients");
const manifests = (fs.existsSync(DIR) ? fs.readdirSync(DIR) : []).sort()
  .map((id) => JSON.parse(fs.readFileSync(path.join(DIR, id, "client.json"), "utf8")))
  .filter((m) => m.firmId === firm.id);
const clients = manifests.map((m) => {
  const id = m.id;
  const raws = CASES.filter((c) => c.client.id === id).map((c) => c.raw as { inbox?: object });
  return { ...clientFiles(m, raws.find((r) => r.inbox)?.inbox, raws.flatMap(citedFiles)), foreign: raws.flatMap(foreignFiles) };
});

export default function UploadPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-wrap gap-1">
          <span className="pill">{firm.name}</span>
          {firm.sample && <span className="pill pending">{SAMPLE_DATA_LABEL}</span>}
        </div>
        <h1 className="display-title text-display">Client files</h1>
        <UploadView clients={clients} />
      </main>
    </Workspace>
  );
}
