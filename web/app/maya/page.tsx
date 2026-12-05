import type { Metadata, Viewport } from "next";
import MayaView from "../../components/MayaView";

export const metadata: Metadata = {
  title: "Fiona · Keane & Keith",
  description: "Maya's message view of the Steamline deal check",
};

export const viewport: Viewport = {
  viewportFit: "cover",
};

export default function MayaPage() {
  return <MayaView />;
}
