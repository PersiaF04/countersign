import type { Metadata } from "next";
import Workspace from "../../components/Workspace";
import TelegramCard from "../../components/channels/TelegramCard";
import PhoneMock from "../../components/channels/PhoneMock";
import { buildDealReply } from "../../components/channels/telegramReply";
import VoiceCard from "../../components/channels/VoiceCard";
import WhatsAppCard from "../../components/channels/WhatsAppCard";
import N8nCard from "../../components/channels/N8nCard";
import deal from "../../public/data/deal.json";
import type { Deal } from "../../lib/deal";
import { answerFor, findScenario, NO_SCENARIO } from "../../lib/scenario";

const VOICE_ASK = "What if they pay in 60 days?";
const voiceScenario = findScenario(deal as unknown as Deal, VOICE_ASK);

export const metadata: Metadata = {
  title: "Channels · Larkhall deal check",
  description: "How Maya reaches Fiona's agent: Telegram, voice notes, WhatsApp and the n8n workflows behind them",
};

export default function ChannelsPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-5">
        <div className="flex flex-wrap gap-1.5">
          <span className="pill">Keane &amp; Keith</span>
          <span className="pill">Larkhall</span>
        </div>
        <h1 className="display-title text-[26px] sm:text-[32px]">How Maya reaches the agent</h1>
        <p className="text-sm text-muted">
          Maya asks from her phone. Every answer comes from the same checked figures Fiona sees here, and
          Fiona confirms before anything goes to Steamline.
        </p>
        <TelegramCard>
          <PhoneMock ask="Can I take it?" reply={buildDealReply(deal)} />
        </TelegramCard>
        <VoiceCard ask={VOICE_ASK} answer={voiceScenario ? answerFor(voiceScenario) : NO_SCENARIO} />
        <WhatsAppCard />
        <N8nCard />
      </main>
    </Workspace>
  );
}
