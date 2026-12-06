import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Two faces, one job each: Plex Sans for every word and figure, Plex Mono only for source
// references (file, row), so mono always means "this points to a file".
// Bundled from @fontsource (OFL) instead of next/font/google: the build no longer downloads fonts,
// which failed CI intermittently ("An error occurred in next/font"). The latin subset includes £.
const sans = localFont({ variable: "--font-plex-sans", display: "swap", src: [{ path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" }, { path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" }, { path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" }, { path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" }] });
const mono = localFont({ variable: "--font-plex-mono", display: "swap", src: [{ path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" }, { path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" }, { path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" }] });

export const metadata: Metadata = {
  title: "Countersign",
  description: "Client review desk for checking figures, alerts and draft replies",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${mono.variable}`}>
      <body className="antialiased">
        <noscript>
          <style>{".m-cascade{opacity:1!important;transform:none!important}"}</style>
        </noscript>
        {children}
      </body>
    </html>
  );
}
