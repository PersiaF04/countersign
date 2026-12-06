import PhoneMock from "./PhoneMock";
import SourceChip from "../landing/SourceChip";
import PocketFdAsk from "./PocketFdAsk";
import { CASES, caseById } from "../../lib/cases";
import { answerFigures, composeReply, ruleFor } from "../../lib/pocketFd";
import { REVIEWER } from "../../lib/firm";

// The pocket FD for Helen: she asks out loud, the reviewer countersigns, the answer comes back spoken
// and names the rule that changed it. The phone replays the sample case; it is not a live call.
export default function PocketFdCard() {
  const c = caseById("carter-tax-check");
  if (!c) return null;
  const voice = !!(process.env.ELEVENLABS_API_KEY && process.env.VOICE_REPLY_SECRET);
  const { text } = composeReply(c, `${c.verdict.headline}.`);
  const figures = answerFigures(c);
  const options = CASES.filter((x) => ruleFor(x) && x.ask.text).map((x) => ({ caseId: x.id, contact: x.client.contact, label: `${x.client.contact.split(" ")[0]} · ${x.kind.replace(/-check$/, "").replace(/-/g, " ")}`, ask: x.ask.text }))
    .sort((a, b) => Number(b.caseId === "larkhall-deal-check") - Number(a.caseId === "larkhall-deal-check"));
  return (
    <section className="on-dark card min-w-0" aria-labelledby="ch-pocket-fd">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 id="ch-pocket-fd" className="card-title">Pocket FD: ask out loud, hear it back</h2>
        <span className={`pill ${voice ? "ok" : "held"}`}>{voice ? "voice connected" : "voice not connected"}</span>
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <ol className="flex max-w-[22rem] list-decimal flex-col gap-2 pl-5 text-body text-muted">
          <li>{c.client.contact} sends a voice note on Telegram or WhatsApp.</li>
          <li>{REVIEWER} countersigns the checked answer on the desk.</li>
          <li>The answer goes back spoken by ElevenLabs, ending with the rule that changed it, taken from the case&apos;s own catch.</li>
          {!voice && <li className="text-ink">Voice is not connected here (needs ELEVENLABS_API_KEY and VOICE_REPLY_SECRET), so the signed answer goes back as text.</li>}
        </ol>
        <ul className="flex max-w-[22rem] flex-col gap-2 text-body text-muted" aria-label="Figures behind this answer">
          {figures.map((f) => (
            <li key={f.id}><span className="num text-ink">{f.label} {f.display}</span> <SourceChip source={f.sources[0]} more={f.sources.length - 1} /></li>
          ))}
          <li><a className="underline" href={`/cases/${c.id}`}>Open the case and its sources</a></li>
        </ul>
        <PhoneMock ask={c.ask.text} reply={text} caption="Sample replay of the signed answer, not a live call" />
      </div>
      <PocketFdAsk options={options} reviewer={REVIEWER} />
    </section>
  );
}
