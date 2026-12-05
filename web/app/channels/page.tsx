import type { Metadata } from "next";
import Workspace from "../../components/Workspace";
import TelegramCard from "../../components/channels/TelegramCard";
import PhoneMock from "../../components/channels/PhoneMock";
import { buildDealReply } from "../../components/channels/telegramReply";
import deal from "../../public/data/deal.json";

export const metadata: Metadata = {
  title: "Channels · Larkhall deal check",
  description: "How Maya reaches Fiona's agent: Telegram, voice notes, WhatsApp and the n8n workflows behind them",
};

export default function ChannelsPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-6">
        <nav aria-label="Breadcrumb" className="text-[13px] text-muted">
          Keane &amp; Keith / <a href="/" className="hover:text-ink">Larkhall</a> / Channels
        </nav>
        <h1 className="display-title text-[26px] sm:text-[32px]">How Maya reaches the agent</h1>
        <p className="text-sm text-muted">
          Maya asks from her phone. Every answer comes from the same checked figures Fiona sees here, and
          Fiona confirms before anything goes to Steamline.
        </p>
        <TelegramCard>
          <PhoneMock ask="Can I take it?" reply={buildDealReply(deal)} />
        </TelegramCard>
      </main>
    </Workspace>
  );
}
