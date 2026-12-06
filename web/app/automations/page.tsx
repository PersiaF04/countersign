import type { Metadata } from "next";
import Workspace from "../../components/Workspace";
import { activityFeed } from "./feed";

export const metadata: Metadata = { title: "Automations · Countersign" };
export const dynamic = "force-dynamic";

export default function AutomationsPage() {
  const feed = activityFeed();
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">Automations</h1>
        <section className="card flex flex-col gap-1 p-4" aria-labelledby="activity-feed">
          <h2 id="activity-feed" className="card-title">Activity feed</h2>
          <span className="pill self-start">{feed.label}</span>
          <p className="text-sm text-muted">{feed.detail}</p>
        </section>
      </main>
    </Workspace>
  );
}
