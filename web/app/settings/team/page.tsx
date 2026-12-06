import type { Metadata } from "next";
import { AuthPage, NotEnabled } from "../../../components/AuthScreens";
import TeamSettings from "../../../components/TeamSettings";
import { authEnabled } from "../../../lib/auth/types";

export const metadata: Metadata = { title: "Team · Countersign" };
export const dynamic = "force-dynamic";

export default function TeamPage() {
  return <AuthPage title="Team">{authEnabled() ? <TeamSettings /> : <NotEnabled />}</AuthPage>;
}
