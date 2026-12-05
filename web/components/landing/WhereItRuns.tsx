import { Reveal } from "./motion";

const PLACES = [
  ["n8n", "Holds a suspect payment and logs every decision Fiona makes."],
  ["Telegram", "Maya asks by text or voice note and gets a checked answer back."],
  ["ElevenLabs voice", "Turns a spoken what-if into text for the forecast."],
  ["Claude", "Drafts Fiona's reply. Code checks every figure in it before she sees it."],
];

export default function WhereItRuns() {
  return (
    <section aria-labelledby="where" className="py-16">
      <h2 id="where" className="display-title text-3xl text-ink sm:text-4xl">Where it runs</h2>
      <Reveal>
        <ul className="mt-8 grid gap-x-8 border-t border-line sm:grid-cols-2">
          {PLACES.map(([name, what]) => (
            <li key={name} className="border-b border-line py-4">
              <span className="font-display text-lg font-semibold text-ink">{name}</span>
              <p className="mt-1 text-sm text-muted">{what}</p>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
