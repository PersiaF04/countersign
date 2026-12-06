"use client";
// Passkey screens (#345) on the docs/auth.md flow: sign in and accept an invite; the team is TeamSettings. Each says so when sign-in is off.
import { useEffect, useId, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import Button from "./Button";
import { Section } from "./FirmSettings";
import Workspace from "./Workspace";

const UNSUPPORTED = "This browser can't use passkeys. Open this page in a current Safari, Chrome, Edge or Firefox.";
export const INPUT = "min-h-11 min-w-0 rounded-button border border-line bg-paper px-2 text-body";
export const LINK = "text-body underline decoration-line underline-offset-4 hover:text-ink";

export class Failed extends Error { constructor(readonly status: number, message: string) { super(message); } }
export async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Failed(r.status, j.error ?? `${url} answered ${r.status}`);
  return j as T;
}
export const why = (e: unknown) => e instanceof Error && e.name === "NotAllowedError"
  ? "The passkey prompt was closed or timed out. Nothing was saved; try again." : e instanceof Error ? e.message : String(e);
export const Alert = ({ msg }: { msg: string | null }) => <p role="alert" className="text-body text-alert empty:hidden">{msg}</p>;

export function AuthPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Workspace>
      <main className="mx-auto flex max-w-[960px] min-w-0 flex-col gap-3 p-3 sm:p-4">
        <h1 className="display-title text-display">{title}</h1>
        {children}
      </main>
    </Workspace>
  );
}

export function NotEnabled() {
  return (
    <Section id="auth-off" title="Sign-in is not enabled on this deployment">
      <p className="text-body text-muted">This deploy is open to anyone, so it has no accounts, passkeys or invites. A firm turns sign-in on (COUNTERSIGN_AUTH=1) before it loads its own files.</p>
      <a href="/desk" className={`${LINK} self-start`}>Back to the review queue</a>
    </Section>
  );
}

export function SignIn() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [ok, setOk] = useState(true);
  useEffect(() => setOk(browserSupportsWebAuthn()), []);
  async function go() {
    setBusy(true); setError(null);
    try {
      const { options } = await call<{ options: PublicKeyCredentialRequestOptionsJSON }>("/api/auth/login/options", {});
      await call("/api/auth/login/verify", { response: await startAuthentication({ optionsJSON: options }) });
      location.assign("/desk");
    } catch (e) { setError(why(e)); setBusy(false); }
  }
  return (
    <Section id="sign-in-passkey" title="Use your passkey">
      <p className="text-body text-muted">Your device asks for Face ID, Touch ID, Windows Hello or your security key. There is no password.</p>
      <Button kind="primary" busy={busy} reason={ok ? undefined : "Passkeys aren't supported here"} onClick={go} className="self-start">Sign in with a passkey</Button>
      <Alert msg={error ?? (ok ? null : UNSUPPORTED)} />
      <p className="text-caption text-muted">No passkey yet? Ask your firm&apos;s owner for an invite link.</p>
    </Section>
  );
}

export function AcceptInvite({ token, firmName }: { token: string; firmName: string }) {
  const id = useId();
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [gone, setGone] = useState(!token);
  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Enter your name; it goes on every case you countersign.");
    if (!browserSupportsWebAuthn()) return setError(UNSUPPORTED);
    setBusy(true); setError(null);
    try {
      const { options } = await call<{ options: PublicKeyCredentialCreationOptionsJSON }>("/api/auth/register/options", { token, name: name.trim() });
      await call("/api/auth/register/verify", { token, response: await startRegistration({ optionsJSON: options }) });
      location.assign("/desk");
    } catch (e) { if (e instanceof Failed && e.status === 410) setGone(true); else setError(why(e)); setBusy(false); }
  }
  if (gone) return (
    <div role="alert" className="contents">
      <Section id="invite-gone" title={token ? "This invite link was used or has expired" : "This link has no invite in it"}>
        <p className="text-body text-muted">An invite link works once, for 24 hours. Ask the owner at {firmName} for a new one.</p>
      </Section>
    </div>
  );
  return (
    <Section id="invite-join" title={`Join ${firmName}`}>
      <p className="text-body text-muted">You&apos;ve been invited to review cases at {firmName}. You&apos;ll make a passkey on this device; the link works once, within 24 hours of being made.</p>
      <form onSubmit={join} noValidate className="flex flex-col gap-2">
        <label htmlFor={id} className="text-caption text-muted">Your name</label>
        <input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} aria-invalid={!!error || undefined} className={`${INPUT} sm:max-w-sm`} />
        <Button type="submit" kind="primary" busy={busy} className="self-start">Create passkey and join</Button>
        <Alert msg={error} />
      </form>
    </Section>
  );
}
