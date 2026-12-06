import type { Metadata } from "next";
import Workspace from "../../components/Workspace";

export const metadata: Metadata = { title: "Security & data · Countersign" };

type Part = { id: string; title: string; items: [string, string][] };

// Plain statements of what the app does today. Change them when storage (#339) and sign-in (#340) land.
const PARTS: Part[] = [
  {
    id: "data-where",
    title: "Where data lives",
    items: [
      ["Client files", "A synthetic sample pack kept in the public GitHub repository. There are no real clients and no real client files."],
      ["Checked figures", "Built by the engine from that pack and shipped with the app as static JSON. The app reads them; nothing writes to them."],
      ["Decisions", "Approve, edit and hold go to an n8n decision table, and to a Vercel KV list when one is configured. With neither, they live in server memory and are gone on restart, and the screen says so."],
    ],
  },
  {
    id: "data-encryption",
    title: "Encryption",
    items: [
      ["In transit", "Every page and every call to the services below goes over HTTPS."],
      ["At rest", "Countersign adds no encryption of its own yet. Stored data relies on each provider's storage."],
    ],
  },
  {
    id: "data-retention",
    title: "Retention and deletion",
    items: [
      ["Retention", "The sample pack stays in git history for good. Decisions in n8n and KV are kept until someone clears them; there is no expiry."],
      ["Deletion", "There is no delete button. Clearing data means removing files from the repository or clearing the n8n table and KV list by hand."],
    ],
  },
  {
    id: "data-services",
    title: "Services that see data",
    items: [
      ["Hosting", "Vercel runs the app and, when configured, the KV decision list."],
      ["Workflows", "n8n Cloud keeps the decision and bank-change hold logs and runs the Telegram bot."],
      ["Model", "Anthropic drafts replies and reads receipts. Its output is checked against the engine figures or the source text before a reviewer sees it."],
      ["Voice and chat", "ElevenLabs (voice), Twilio (WhatsApp) and Telegram, each only when its key is set. Without a key the feature is off and labelled off."],
    ],
  },
  {
    id: "data-scope",
    title: "Real client data",
    items: [
      ["Today", "Synthetic data only. Real client data is out of scope until a data processing agreement (DPA) is signed and storage and sign-in are built."],
      ["Onboarding, once those land", "Create the firm, add a reviewer, add a client, upload a statement and open the first checked case. Not built yet: the Settings checklist shows the steps against the sample firm."],
    ],
  },
];

export default function SecurityPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">Security &amp; data</h1>
        <p className="text-body text-muted">What Countersign does with data today. It runs on synthetic sample data only.</p>
        {PARTS.map((p) => (
          <section key={p.id} aria-labelledby={p.id} className="on-dark card flex min-w-0 flex-col gap-3">
            <h2 id={p.id} className="card-title">{p.title}</h2>
            <dl className="flex flex-col gap-3">
              {p.items.map(([term, text]) => (
                <div key={term} className="flex min-w-0 flex-col gap-1">
                  <dt className="text-body font-medium text-ink">{term}</dt>
                  <dd className="text-body text-muted">{text}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </main>
    </Workspace>
  );
}
