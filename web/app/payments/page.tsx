import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { headers } from "next/headers";
import PaymentRun from "../../components/PaymentRun";
import { firm, FIRM_DIR } from "../../lib/firm";
import { clientDataUrl } from "../../lib/clientData";
import Workspace from "../../components/Workspace";

export const metadata: Metadata = { title: "Payment run · Countersign" };

// The firm clients a run may be checked for (each client's manifest), defaulting to the displayed run's.
const DIR = path.join(process.cwd(), "..", ...FIRM_DIR, "clients");
const clients = (fs.existsSync(DIR) ? fs.readdirSync(DIR) : []).sort()
  .map((id) => JSON.parse(fs.readFileSync(path.join(DIR, id, "client.json"), "utf8")))
  .filter((m) => m.firmId === firm.id).map((m) => ({ id: m.id as string, name: (m.name ?? m.id) as string }));

// The run comes from the signed-in route (#496), so the shown client is the first the route answers for —
// a bundled public/data directory can name the sample firm's client, which must never mask a real firm's run.
async function clientWithRun() {
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const cookie = h.get("cookie") ?? "";
  for (const { id } of clients) {
    const r = await fetch(`${base}${clientDataUrl(id, "payment-run")}`, { headers: { cookie }, cache: "no-store" });
    if (r.ok) return id;
    await r.body?.cancel();
  }
  return clients[0]?.id;
}

export default async function PaymentsPage() {
  const client = await clientWithRun();
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">Payment run</h1>
        <PaymentRun client={client ?? "<client>"} clients={clients} url={client ? clientDataUrl(client, "payment-run") : undefined} />
      </main>
    </Workspace>
  );
}
