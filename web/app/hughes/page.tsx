// Second client, same engine: Sam Hughes's CIS check, read from the engine's hughes.json.
import data from "../../public/data/hughes.json";
import Workspace from "../../components/Workspace";
import HughesView, { type Hughes } from "../../components/HughesView";

export const metadata = { title: "Hughes Build & Renovate · CIS check" };

export default function HughesPage() {
  return (
    <Workspace>
      <HughesView data={data as Hughes} />
    </Workspace>
  );
}
