import PhoneMock from "./PhoneMock";
import { caseById } from "../../lib/cases";
import { composeReply } from "../../lib/pocketFd";
import { REVIEWER } from "../../lib/firm";

// The pocket FD for Helen: she asks out loud, the reviewer countersigns, the answer comes back spoken
// and names the rule that changed it. The phone replays the sample case; it is not a live call.
export default function PocketFdCard() {
  const c = caseById("carter-tax-check");
  if (!c) return null;
  const voice = !!process.env.ELEVENLABS_API_KEY;
  const { text } = composeReply(c, `${c.verdict.headline}.`);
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
          {!voice && <li className="text-ink">Voice is not connected here (no ElevenLabs key), so the signed answer goes back as text.</li>}
        </ol>
        <PhoneMock ask={`Voice note: “${c.ask.text}”`} reply={text} caption="Sample replay of the signed answer, not a live call" />
      </div>
    </section>
  );
}
