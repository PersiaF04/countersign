import type { Metadata } from "next";
import Workspace from "../../components/Workspace";
import TelegramCard from "../../components/channels/TelegramCard";
import PocketFdCard from "../../components/channels/PocketFdCard";
import PhoneMock from "../../components/channels/PhoneMock";
import { buildDealReply } from "../../components/channels/telegramReply";
import deal from "../../public/data/deal.json";
import { EmptyState } from "../../components/States";
import { FIRM, IS_SAMPLE_FIRM, SAMPLE_DATA_LABEL, firm } from "../../lib/firm";

export const metadata: Metadata = {
  title: "Channels · Countersign",
  description: "How clients reach the review agent: Telegram, voice notes, WhatsApp and the n8n workflows behind them",
};

export default function ChannelsPage() {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-wrap gap-1">
          <span className="pill">{FIRM}</span>
          {IS_SAMPLE_FIRM && <span className="pill pending">{SAMPLE_DATA_LABEL}</span>}
        </div>
        <h1 className="display-title text-display">How clients reach the agent</h1>
        <p className="text-sm text-muted">
          Clients ask from their phone. Every answer comes from the same checked figures the reviewer sees here, and
          the reviewer confirms before anything is sent.
        </p>
        {firm.channels.length ? (
          <>
            <TelegramCard>
              <PhoneMock ask="Can I take it?" reply={buildDealReply(deal)} />
            </TelegramCard>
            <PocketFdCard />
          </>
        ) : (
          <div className="on-dark card">
            <EmptyState id="channels-empty" title="No channels connected" action={{ label: "Connect a channel", href: "/settings#firm-channels" }}
              line="Questions clients send by WhatsApp, Telegram or email arrive here for review." />
          </div>
        )}
      </main>
    </Workspace>
  );
}
