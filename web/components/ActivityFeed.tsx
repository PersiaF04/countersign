"use client";
// Live rail of what just happened: agent steps, n8n holds, saved decisions, drafts, voice answers.
// Every line comes from a real handler via lib/activity.ts.
import { useActivity } from "../lib/activity";

const PILL = { ok: "ok", alert: "missing", pending: "pending", info: "info" } as const;

export default function ActivityFeed() {
  const items = useActivity();
  return (
    <section className="on-dark card rise-in min-w-0" aria-live="polite" aria-label="Activity">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="card-title">Activity</h2>
        <span className="flex items-center gap-1.5 font-mono text-[10px] text-muted">
          <span className={`h-1.5 w-1.5 rounded-full ${items.length ? "bg-green" : "bg-line"}`} />live · {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="font-mono text-[10.5px] text-muted">Waiting for the agent run…</p>
      ) : (
        <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
          {items.map((e) => (
            <li key={e.id} className="feed-in grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 border-b border-line pb-1.5 last:border-b-0">
              <span className={`pill ${PILL[e.tone]} h-fit px-1.5 text-[10px]`}>{e.kind}</span>
              <span className="min-w-0 break-words leading-snug">
                {e.text}
                <span className="num ml-1.5 text-[10px] text-muted">{e.at}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
