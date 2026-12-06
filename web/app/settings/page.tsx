import type { Metadata } from "next";
import Workspace from "../../components/Workspace";
import FirmSettings from "../../components/FirmSettings";
import OnboardingChecklist from "../../components/OnboardingChecklist";
import { CASES } from "../../lib/cases";
import { firm, SAMPLE_DATA_LABEL } from "../../lib/firm";
import { checklist } from "../../lib/onboarding";

export const metadata: Metadata = { title: "Firm settings · Countersign" };

const steps = checklist({
  reviewers: firm.reviewers.filter((p) => p.role === "reviewer").length,
  clients: new Set(CASES.map((c) => c.client.id)).size,
  bankStatement: CASES.flatMap((c) => c.figures.flatMap((f) => f.sources)).find((s) => s.file.includes("/bank/")),
  firstCaseHref: CASES[0] && `/cases/${CASES[0].id}`,
  casesOpened: null,
});

export default function SettingsPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-wrap gap-1">
          <span className="pill">{firm.name}</span>
          {firm.sample && <span className="pill pending">{SAMPLE_DATA_LABEL}</span>}
        </div>
        <h1 className="display-title text-display">Firm settings</h1>
        <p className="text-body text-muted">Read-only for now: editing needs reviewer sign-in and a firm store, which aren&apos;t built yet.</p>
        <OnboardingChecklist steps={steps} />
        <FirmSettings firm={firm} />
      </main>
    </Workspace>
  );
}
