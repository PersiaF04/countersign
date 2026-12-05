import { Fragment } from "react";
import s from "./VoiceFlow.module.css";

// How a Telegram voice note becomes a spoken answer. The example answer is computed at
// build time from the engine's scenario table, the same way /api/voice answers.
const STEPS = [
  { tag: "Telegram", title: "Maya sends a voice note", body: "n8n picks it up and downloads the audio." },
  { tag: "ElevenLabs", title: "Speech to text", body: "scribe_v1 turns the audio into her question as text." },
  { tag: "What-if engine", title: "Look up the scenario", body: "The question is matched to a case the engine already worked out. No model does the maths." },
  { tag: "ElevenLabs", title: "Spoken answer", body: "The answer is read aloud and sent back as a voice message, with the text under it." },
];

export default function VoiceCard({ ask, answer }: { ask: string; answer: string }) {
  return (
    <section className="on-dark card min-w-0" aria-labelledby="ch-voice">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 id="ch-voice" className="card-title">Voice notes</h2>
        <span className="pill ok">live on Telegram</span>
      </div>
      <ol className="flex flex-col md:flex-row md:items-stretch">
        {STEPS.map((st, i) => (
          <Fragment key={st.title}>
            {i > 0 && (
              <li aria-hidden="true" style={{ animationDelay: `${(i - 1) * 2}s` }}
                className={`${s.link} mx-auto h-6 w-6 shrink-0 bg-[linear-gradient(rgba(232,238,242,0.2),rgba(232,238,242,0.2))] bg-[length:1px_100%] bg-center bg-no-repeat md:mx-0 md:self-center md:bg-[length:100%_1px]`} />
            )}
            <li style={{ animationDelay: `${i * 2}s` }}
              className={`${s.step} min-w-0 flex-1 rounded-[10px] border border-line bg-[#0e1217] p-3 text-muted`}>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.6px]">{i + 1} · {st.tag}</div>
              <div className="mt-1 text-[13px] font-semibold text-ink">{st.title}</div>
              <p className="mt-1 text-[12.5px] leading-snug">{st.body}</p>
            </li>
          </Fragment>
        ))}
      </ol>
      <div className="mt-4 rounded-[10px] border border-line p-3 text-sm">
        <div className="text-muted">Example answer, from the engine&apos;s scenario table</div>
        <p className="mt-1">Maya: “{ask}”</p>
        <p className="mt-1">Agent: {answer}</p>
      </div>
    </section>
  );
}
