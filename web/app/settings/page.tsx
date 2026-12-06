import type { Metadata } from "next";
import Workspace from "../../components/Workspace";
import FirmSettings from "../../components/FirmSettings";
import OnboardingChecklist from "../../components/OnboardingChecklist";
import { firm, SAMPLE_DATA_LABEL } from "../../lib/firm";
import { firmFacts } from "../../components/onboardingFacts";

export const metadata: Metadata = { title: "Firm settings · Countersign" };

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
        <OnboardingChecklist facts={firmFacts()} />
        <FirmSettings firm={firm} />
      </main>
    </Workspace>
  );
}
