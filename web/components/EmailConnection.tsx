"use client";

// Email connection, read-only from firm.json. Testing the inbound address and connecting a mailbox are
// write paths that wait on the inbound provider (#227) and the sender (#228); only Copy acts.
import { useState } from "react";
import type { EmailLink, FirmEmail } from "../lib/firm";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" }) : "");

function Status({ link }: { link: EmailLink | null }) {
  if (!link) return <span className="pill">Not connected</span>;
  return link.status === "connected" ? <span className="pill ok">Connected</span> : <span className="pill missing">Failing</span>;
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-ghost" onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), () => setDone(false))}>
      {done ? "Copied" : "Copy address"}
    </button>
  );
}

function Row({ title, link, empty, blocked, copy }: { title: string; link: EmailLink | null; empty: string; blocked: string; copy?: boolean }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 border-b border-line py-3 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body font-medium text-ink">{title}</h3>
        <Status link={link} />
      </div>
      {link ? (
        <>
          <p className="flex flex-wrap items-center gap-2">
            <span className="num break-all text-body text-ink">{link.address}</span>
            {copy && <Copy text={link.address} />}
          </p>
          {link.status === "failing" ? (
            <p role="alert" className="text-caption text-alert">Failing{link.checkedAt ? ` since ${when(link.checkedAt)}` : ""}: {link.error ?? "no reason given"}</p>
          ) : (
            link.checkedAt && <p className="text-caption text-muted">{link.provider ? `${link.provider} · ` : ""}last checked {when(link.checkedAt)}</p>
          )}
        </>
      ) : (
        <p className="rounded-card border border-dashed border-line p-3 text-body text-muted">{empty}</p>
      )}
      <p className="text-caption text-muted">{blocked}</p>
    </li>
  );
}

export default function EmailConnection({ email }: { email: FirmEmail }) {
  return (
    <ul className="flex flex-col">
      <Row title="Inbound address" link={email.inbound} copy
        empty="No inbound address yet. Clients will forward bills and supplier emails here, and each one becomes evidence with its source."
        blocked="Send a test message: not built yet, it needs the inbound email provider." />
      <Row title="Sending mailbox" link={email.sending}
        empty="No mailbox connected. Countersigned replies go out on the channels above only."
        blocked="Connect a mailbox: not built yet, it needs the email sender." />
    </ul>
  );
}
