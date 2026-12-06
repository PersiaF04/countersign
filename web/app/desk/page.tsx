import OnboardingChecklist from "../../components/OnboardingChecklist";
import { firmFacts } from "../../components/onboardingFacts";
import ReviewQueue from "../../components/ReviewQueue";
import Workspace from "../../components/Workspace";

export const metadata = { title: "Review queue · Countersign" };
// Today's date and the "Due in N days" statuses are read at render, so re-render hourly.
export const revalidate = 3600;

export default function Page() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <OnboardingChecklist facts={firmFacts()} onDesk />
        <ReviewQueue />
      </main>
    </Workspace>
  );
}
