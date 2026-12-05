// The n8n workflows behind the channels, each linked to its JSON export in the repo.
export const n8nUrl = (file: string) => `https://github.com/PersiaF04/larkhall-deal-check/blob/main/n8n/${file}`;

const FLOWS = [
  { name: "Bank-change hold", file: "bank-change-hold.json", status: "live",
    does: "Checks a supplier email's sender domain against known suppliers. A look-alike domain holds the payment, logs it and emails Fiona to approve." },
  { name: "Decision log", file: "decision-log.json", status: "live",
    does: "Saves each decision Fiona makes on the review screen to an n8n data table, so there is a record." },
  { name: "Telegram agent", file: "telegram-agent.json", status: "live",
    does: "Answers Maya on @larkhall_fiona_bot: the checked verdict, the Bluebell hold, and what-ifs by text or voice note." },
  { name: "WhatsApp agent", file: "whatsapp-agent.json", status: "waiting on Twilio",
    does: "The same answers over WhatsApp through Twilio, including voice notes. Waiting on a paid sender." },
];

export default function N8nCard() {
  return (
    <section className="on-dark card min-w-0" aria-labelledby="ch-n8n">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 id="ch-n8n" className="card-title">n8n workflows</h2>
      </div>
      <ul>
        {FLOWS.map((f) => (
          <li key={f.file} className="aprow">
            <div className="min-w-0 flex-1 basis-[16rem]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{f.name}</span>
                <span className={`pill ${f.status === "live" ? "ok" : "pending"}`}>{f.status}</span>
              </div>
              <p className="mt-1 text-[13px] text-muted">{f.does}</p>
            </div>
            <a className="btn-ghost max-w-full" href={n8nUrl(f.file)} target="_blank" rel="noreferrer">
              <span className="truncate">{f.file}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
