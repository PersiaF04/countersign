// Client switcher: one card per client, read from the engine's deal.json and hughes.json.
import deal from "../../public/data/deal.json";
import hughes from "../../public/data/hughes.json";
import ClientCard, { type Client } from "../../components/ClientCard";
import Workspace from "../../components/Workspace";

export const metadata = { title: "Clients · Keane & Keith" };

const CLIENTS: Client[] = [
  { name: "Larkhall Coffee Roasters", contact: "Maya Fernandes", href: "/cases/larkhall-deal-check", verdict: deal.verdict, alerts: deal.alerts },
  { name: hughes.name, contact: hughes.contact, href: "/cases/hughes-cis-check", verdict: hughes.verdict, alerts: hughes.alerts },
];

export default function ClientsPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-5">
        <h1 className="display-title text-[26px] sm:text-[32px]">Clients</h1>
        <div className="grid gap-3 md:grid-cols-2">
          {CLIENTS.map((c) => <ClientCard key={c.href} c={c} />)}
        </div>
      </main>
    </Workspace>
  );
}
