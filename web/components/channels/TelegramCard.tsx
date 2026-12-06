import QRCode from "qrcode";
import { BOT_URL } from "./telegramReply";

// Server component: the QR code is drawn once at build time as inline SVG, no remote service.
export default async function TelegramCard({ children }: { children?: React.ReactNode }) {
  if (!BOT_URL) return null;
  const qr = await QRCode.toString(BOT_URL, { type: "svg", margin: 1, color: { dark: "#0c0f12", light: "#ffffff" } });
  return (
    <section className="on-dark card min-w-0" aria-labelledby="ch-telegram">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 id="ch-telegram" className="card-title">Telegram</h2>
        <span className="pill ok">live</span>
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="flex flex-col items-start gap-3">
          <div className="w-40 rounded-card bg-white p-2 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full"
            role="img" aria-label={`QR code for ${BOT_URL}`} dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="max-w-[16rem] text-body text-muted">
            Scan this or search <span className="num text-ink">{BOT_URL.replace(/^https:\/\/t\.me\//, "@")}</span>, then type
            “can I take it?” or send a voice note.
          </p>
          <a className="btn-light" href={BOT_URL} target="_blank" rel="noreferrer">Open in Telegram</a>
        </div>
        {children}
      </div>
    </section>
  );
}
