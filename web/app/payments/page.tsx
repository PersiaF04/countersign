import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import PaymentRun from "../../components/PaymentRun";
import Workspace from "../../components/Workspace";

export const metadata: Metadata = { title: "Payment run · Countersign" };

// Read at build time: the first client the engine wrote a payment_run.json for (engine/CONTRACT.md).
const DATA = path.join(process.cwd(), "public", "data");
const client = fs.readdirSync(DATA).sort().find((d) => fs.existsSync(path.join(DATA, d, "payment_run.json")));
const has = (f: string) => !!client && fs.existsSync(path.join(DATA, client, f));

export default function PaymentsPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">Payment run</h1>
        <PaymentRun client={client ?? "<client>"} url={client ? `/data/${client}/payment_run.json` : undefined}
          heldCsv={has("payment_run_held.csv") ? `/data/${client}/payment_run_held.csv` : undefined} />
      </main>
    </Workspace>
  );
}
