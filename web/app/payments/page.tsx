import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import PaymentRun from "../../components/PaymentRun";
import { authEnabled } from "../../lib/auth/types";
import { clientDataUrl } from "../../lib/clientData";
import { loadedFirm, outputDir, readClientFile } from "../../lib/engineOutput";
import Workspace from "../../components/Workspace";

export const metadata: Metadata = { title: "Payment run · Countersign" };
// Request-time: the shown client depends on engine output written after the build.
export const dynamic = "force-dynamic";

// The loaded firm's client manifests — the real firm's under COUNTERSIGN_FIRM, the sample's otherwise —
// each read the same way the clients route scopes them (#496).
function firmClients(): { id: string; name: string }[] {
  const f = loadedFirm(!authEnabled());
  const dir = path.join(f.firmDir, "clients");
  return (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []).flatMap((id) => {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, id, "client.json"), "utf8"));
      return [{ id: m.id as string, name: (m.name ?? m.id) as string }];
    } catch { return []; }
  });
}

// The shown client is the first whose payment_run.json the route would serve — readClientFile applies the
// same scoping, so a bundled public/data directory can never mask a real firm's run (#496).
function clientWithRun(clients: { id: string }[]): string | undefined {
  const open = !authEnabled(), f = loadedFirm(open), out = outputDir(open, f);
  if (typeof out !== "string") return clients[0]?.id;
  return clients.find((c) => readClientFile(f, out, c.id, "payment-run"))?.id ?? clients[0]?.id;
}

export default function PaymentsPage() {
  const clients = firmClients();
  const client = clientWithRun(clients);
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">Payment run</h1>
        <PaymentRun client={client ?? "<client>"} clients={clients} url={client ? clientDataUrl(client, "payment-run") : undefined} />
      </main>
    </Workspace>
  );
}
