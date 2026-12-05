import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Larkhall deal check",
  description: "Fiona's review screen for Larkhall Coffee Roasters",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="antialiased">{children}</body>
    </html>
  );
}
