import { n8nUrl } from "./N8nCard";

// Honest status: the WhatsApp agent is built but cannot reach Maya yet.
export default function WhatsAppCard() {
  return (
    <section className="on-dark card min-w-0" aria-labelledby="ch-whatsapp">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 id="ch-whatsapp" className="card-title">WhatsApp</h2>
        <span className="pill pending">not live yet</span>
      </div>
      <p className="text-sm">
        Built, waiting on a paid Twilio sender (trial accounts can only send templates).
      </p>
      <p className="mt-1 text-sm text-muted">
        It answers the same questions as the Telegram bot, text or voice note, from the same checked deal. Until
        the sender is paid for, only team test numbers on the Twilio Sandbox can reach it.
      </p>
      <a className="btn-ghost mt-3" href={n8nUrl("whatsapp-agent.json")} target="_blank" rel="noreferrer">
        n8n/whatsapp-agent.json on GitHub
      </a>
    </section>
  );
}
