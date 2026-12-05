import Section from "./Section";
import { Reveal } from "./motion";

const CHANNELS = [
  { name: "Telegram", status: "live", tone: "ok", note: "Text or voice notes. Try the demo bot below." },
  { name: "WhatsApp", status: "test numbers only", tone: "pending", note: "Built on the Twilio sandbox; open to our team's numbers until it moves to a paid sender." },
  { name: "Voice", status: "live with a key", tone: "ok", note: "ElevenLabs turns voice notes into text, and can read the answer back." },
];

/** The chat apps clients already use, with each one's honest status. */
export default function Channels() {
  return (
    <Section id="channels" eyebrow="Where your clients already are" title="No portal to log in to. They message you like they do now."
      lede="Answers come from the checked case file, never from free model text.">
      <div className="grid gap-10 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:items-center">
        <Reveal className="card min-w-0 space-y-2 bg-paper">
          <p className="text-caption text-muted">Example conversation</p>
          <p className="ml-auto w-fit max-w-[85%] rounded-[var(--radius-card)] rounded-br-[4px] bg-green-soft px-3 py-2 text-body text-ink">what if they pay in 30 days?</p>
          <p className="ml-auto flex w-fit items-center gap-2 rounded-[var(--radius-card)] rounded-br-[4px] bg-green-soft px-3 py-2 text-body text-ink">
            <span aria-hidden className="inline-block h-2 w-16 rounded-full bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)] bg-[length:6px_100%] opacity-60" />
            <span className="text-caption text-muted">voice note</span>
          </p>
          <p className="w-fit max-w-[85%] rounded-[var(--radius-card)] rounded-bl-[4px] border border-line px-3 py-2 text-body text-muted">Here is what your books say, with the file behind each figure.</p>
        </Reveal>
        <div className="min-w-0">
          <ul className="border-t border-line">
            {CHANNELS.map((c) => (
              <li key={c.name} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                <p className="flex flex-wrap items-center gap-2 font-medium text-ink">{c.name}</p>
                <div className="min-w-0">
                  <span className={`pill ${c.tone}`}>{c.status}</span>
                  <p className="mt-1 text-body text-muted">{c.note}</p>
                </div>
              </li>
            ))}
          </ul>
          <a href="https://t.me/larkhall_fiona_bot" target="_blank" rel="noopener noreferrer" className="btn-ghost mt-6 min-h-11 px-4 text-sm">
            Try the demo bot on Telegram
          </a>
        </div>
      </div>
    </Section>
  );
}
