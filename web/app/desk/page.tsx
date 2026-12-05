import ReviewQueue from "../../components/ReviewQueue";
import Workspace from "../../components/Workspace";

export const metadata = { title: "Review queue · Countersign" };

export default function Page() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <ReviewQueue />
      </main>
    </Workspace>
  );
}
