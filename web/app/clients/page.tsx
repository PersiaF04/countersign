// Client switcher: one card per client, grouped from the Case contract in lib/cases.
import { CASES, type Case, type Client } from "../../lib/cases";
import ClientCard from "../../components/ClientCard";
import Workspace from "../../components/Workspace";

export const metadata = { title: "Clients · Keane & Keith" };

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
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-5">
        <h1 className="display-title text-[26px] sm:text-[32px]">Clients</h1>
        {groups.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {groups.map((g) => <ClientCard key={g.client.id} client={g.client} cases={g.cases} />)}
          </div>
        ) : (
          <p className="on-dark card text-sm text-muted">No cases yet. A client appears here once the engine writes its first case.</p>
        )}
      </main>
    </Workspace>
  );
}
