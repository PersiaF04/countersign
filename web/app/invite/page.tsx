import type { Metadata } from "next";
import { AcceptInvite, AuthPage, NotEnabled } from "../../components/AuthScreens";
import { authEnabled } from "../../lib/auth/types";
import { firm } from "../../lib/firm";

export const metadata: Metadata = { title: "Accept invite · Countersign" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return <AuthPage title="Accept invite">{authEnabled() ? <AcceptInvite token={token} firmName={firm.name} /> : <NotEnabled />}</AuthPage>;
}
