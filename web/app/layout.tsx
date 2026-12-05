import type { Metadata } from "next";
import { Arimo, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

const arimo = Arimo({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-arimo" });
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: "Larkhall deal check",
  description: "Fiona's review screen for Larkhall Coffee Roasters",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${mono.variable} ${arimo.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
