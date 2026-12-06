// Getting-started checklist (#209), read-only: each step is ticked from what the firm's files show.
// Skip and step actions need sign-in, a firm store and an events store, so none are buttons yet.
import type { Source } from "../lib/deal";
import type { Step } from "../lib/onboarding";

const REPO = "https://github.com/PersiaF04/countersign/blob/main/samples/keane-keith/pack/";
const srcUrl = (s: Source) => REPO + encodeURI(s.file) + (s.row ? `#L${s.row}` : s.line ? `#L${s.line}` : "");
const PILL: Record<Step["state"], [string, string]> = { done: ["ok", "Done"], todo: ["", "To do"], unrecorded: ["pending", "Not recorded"] };
const link = "underline decoration-line underline-offset-4 hover:text-ink";

export default function OnboardingChecklist({ steps }: { steps: Step[] }) {
  const done = steps.filter((s) => s.state === "done").length;
  return (
    <section aria-labelledby="onboarding" className="on-dark card flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="onboarding" className="card-title">Getting started</h2>
        <span className="num text-caption text-muted">{done} of {steps.length} done</span>
      </div>
      <ol className="flex flex-col">
        {steps.map((s, i) => (
          <li key={s.id} className="flex min-w-0 flex-col gap-1 border-b border-line py-2 last:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body text-ink"><span className="num text-muted">{i + 1}. </span>{s.label}</span>
              <span className={`pill ${PILL[s.state][0]}`}>{PILL[s.state][1]}</span>
            </div>
            {s.source && <a className={`text-caption text-muted ${link}`} href={srcUrl(s.source)}>Read: {s.source.file.split("/").pop()}</a>}
            {s.href && <a className={`text-caption text-muted ${link}`} href={s.href}>Open the first checked case</a>}
            {s.state !== "done" && s.blocked && <p className="text-caption text-muted">{s.blocked}</p>}
          </li>
        ))}
      </ol>
      <p className="text-caption text-muted">Skipping the checklist needs a saved per-firm setting (#211), so it stays visible for now.</p>
    </section>
  );
}
