// Client switcher: one card per client, grouped from the Case contract in lib/cases.
import { CASES, type Case, type Client } from "../../lib/cases";
import ClientCard from "../../components/ClientCard";
import Workspace from "../../components/Workspace";
import { EmptyState } from "../../components/States";

export const metadata = { title: "Clients · Countersign" };

const byClient = (cases: Case[]) => {
  const groups = new Map<string, { client: Client; cases: Case[] }>();
  for (const c of cases) {
    const g = groups.get(c.client.id) ?? { client: c.client, cases: [] };
    g.cases.push(c);
    groups.set(c.client.id, g);
  }
  return [...groups.values()];
};

export default function ClientsPage() {
  const groups = byClient(CASES);
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">Clients</h1>
        {groups.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {groups.map((g) => <ClientCard key={g.client.id} client={g.client} cases={g.cases} />)}
          </div>
        ) : (
          <div className="on-dark card">
            <EmptyState id="clients-empty" title="No clients yet" action={{ label: "Add a client", href: "/settings#onboarding" }}
              line="A card per client goes here, with its open cases and the money at risk." />
          </div>
        )}
      </main>
    </Workspace>
  );
}
