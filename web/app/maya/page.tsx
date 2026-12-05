import type { Metadata } from "next";
import MayaView from "../../components/MayaView";

export const metadata: Metadata = {
  title: "Your Steamline deal · Keane & Keith",
  description: "Maya's view of the Steamline deal check",
};

export default function MayaPage() {
  return <MayaView />;
}
