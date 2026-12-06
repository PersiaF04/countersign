// Firm settings, read-only from firm.json. Editing needs sign-in and a firm store (#208, #211), so nothing here writes.
import type { Firm, Person } from "../lib/firm";
import EmailConnection from "./EmailConnection";

const ROLE: Record<Person["role"], string> = { reviewer: "Reviewer", preparer: "Preparer" };
const CHANNEL: Record<string, string> = { whatsapp: "WhatsApp", telegram: "Telegram", email: "Email" };
export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-card border border-dashed border-line p-3 text-body text-muted">{children}</p>
);

export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="on-dark card flex min-w-0 flex-col gap-3">
      <h2 id={id} className="card-title">{title}</h2>
      {children}
    </section>
  );
}

export default function FirmSettings({ firm }: { firm: Firm }) {
  return (
    <>
      <Section id="firm-details" title="Firm">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-ground p-3">
            <dt className="text-caption text-muted">Name</dt>
            <dd className="text-body-lg text-ink">{firm.name}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-ground p-3">
            <dt className="text-caption text-muted">Timezone</dt>
            <dd className="text-body-lg text-ink">{firm.timezone}</dd>
          </div>
        </dl>
      </Section>
      <Section id="firm-reviewers" title="Reviewers">
        {firm.reviewers.length ? (
          <ul className="flex flex-col">
            {firm.reviewers.map((r) => (
              <li key={r.id} className="aprow">
                <span className="avatar" aria-hidden="true">{r.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
                <span className="min-w-0 flex-1 basis-40 text-body text-ink">{r.name}</span>
                <span className={`pill ${r.role === "reviewer" ? "info" : ""}`}>{ROLE[r.role]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No reviewers yet. Only a reviewer can countersign, so cases stay unsent until one is added.</Empty>
        )}
        <a href="/settings/team" className="self-start text-caption text-muted underline decoration-line underline-offset-4 hover:text-ink">Sign-in team and invites</a>
      </Section>
      <Section id="firm-signoff" title="Sign-off line">
        {firm.signOff ? (
          <>
            <p className="text-caption text-muted">Every countersigned reply ends with this line.</p>
            <p className="rounded-card border border-line bg-ground p-3 text-body-lg text-ink">— {firm.signOff}</p>
          </>
        ) : (
          <Empty>No sign-off line yet. Replies show the reviewer&apos;s name only until one is set.</Empty>
        )}
      </Section>
      <Section id="firm-channels" title="Channels">
        {firm.channels.length ? (
          <>
            <ul className="flex flex-wrap gap-2">
              {firm.channels.map((c) => <li key={c} className="pill">{CHANNEL[c] ?? c}</li>)}
            </ul>
            <p className="text-caption text-muted">
              firm.json lists the channels, not whether each is live. Telegram and voice status are on{" "}
              <a href="/channels" className="underline decoration-line underline-offset-4 hover:text-ink">Channels</a>.
            </p>
          </>
        ) : (
          <Empty>No channels yet. Clients can&apos;t ask from their phone yet; countersigned answers are copied out by hand.</Empty>
        )}
      </Section>
      <Section id="firm-email" title="Email">
        <EmailConnection email={firm.email} />
      </Section>
    </>
  );
}
