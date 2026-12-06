"use client";
// The firm's sign-in team (#345): members with roles from GET /api/auth/team, and an owner's invite link.
import { useEffect, useId, useState } from "react";
import { Alert, call, Failed, INPUT, LINK, NotEnabled, why } from "./AuthScreens";
import Button from "./Button";
import { Empty, Section } from "./FirmSettings";
import { Bone } from "./States";
import { ROLES, can, type CreateInviteResponse, type Role, type SessionResponse, type TeamResponse } from "../lib/auth/types";

const ROLE: Record<Role, string> = { owner: "Owner: everything, plus invites", reviewer: "Reviewer: countersigns", preparer: "Preparer: drafts, can't countersign" };

type Load = { s: "loading" } | { s: "off" } | { s: "error"; status: number; msg: string } | { s: "ok"; role: Role; members: TeamResponse["members"] };
export default function TeamSettings() {
  const [load, setLoad] = useState<Load>({ s: "loading" });
  useEffect(() => { void (async () => {
    try {
      const me = await call<SessionResponse>("/api/auth/session");
      if (!me.authEnabled) return setLoad({ s: "off" });
      setLoad({ s: "ok", role: me.user.role, ...await call<TeamResponse>("/api/auth/team") });
    } catch (e) { setLoad({ s: "error", status: e instanceof Failed ? e.status : 0, msg: why(e) }); }
  })(); }, []);
  if (load.s === "loading") return <section role="status" className="on-dark card flex flex-col gap-3"><span className="sr-only">Loading the team</span><Bone className="h-4 w-32" /><Bone className="h-8 w-full" /><Bone className="h-8 w-full" /></section>;
  if (load.s === "off") return <NotEnabled />;
  if (load.s === "error") return (
    <Section id="team-error" title={load.status === 401 ? "Sign in to see your team" : load.status === 403 ? "Only owners and reviewers can see the team" : "The team didn't load"}>
      {load.status === 401 ? <a href="/sign-in" className={`${LINK} self-start`}>Sign in with your passkey</a> : <p role="alert" className="text-body text-alert">{load.msg}</p>}
    </Section>
  );
  return (
    <>
      <Section id="team-members" title="Members">
        {load.members.length ? (
          <ul className="flex flex-col">{load.members.map((m) => (
            <li key={m.id} className="aprow">
              <span className="avatar" aria-hidden="true">{m.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
              <span className="min-w-0 flex-1 basis-40 text-body text-ink">{m.name}</span>
              <span className="text-caption text-muted">{ROLE[m.role].split(":")[0]}</span>
            </li>))}
          </ul>
        ) : <Empty>Nobody has joined yet. Each person appears here once they accept an invite and make a passkey.</Empty>}
      </Section>
      {can(load.role, "invite") && <Invite />}
    </>
  );
}

function Invite() {
  const id = useId();
  const [role, setRole] = useState<Role>("reviewer"), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<CreateInviteResponse | null>(null), [copied, setCopied] = useState(false);
  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(null); setCopied(false);
    try { setMade(await call<CreateInviteResponse>("/api/auth/invites", { role })); } catch (err) { setError(why(err)); }
    setBusy(false);
  }
  const copy = () => navigator.clipboard.writeText(made!.link).then(() => setCopied(true), () => setError("Couldn't copy. Select the link and copy it by hand."));
  return (
    <Section id="team-invite" title="Invite someone">
      <form onSubmit={make} className="flex flex-wrap items-end gap-2">
        <span className="flex min-w-0 flex-col gap-1">
          <label htmlFor={id} className="text-caption text-muted">Role</label>
          <select id={id} value={role} onChange={(e) => setRole(e.target.value as Role)} className={INPUT}>{ROLES.map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}</select>
        </span>
        <Button type="submit" kind="primary" busy={busy}>Create invite link</Button>
      </form>
      <Alert msg={error} />
      {made && (
        <div className="flex flex-col gap-2 rounded-card border border-line bg-ground p-3">
          <label htmlFor={`${id}-link`} className="text-caption text-muted">
            {ROLE[made.role].split(":")[0]} invite, works once until {new Date(made.expiresAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}. It won&apos;t be shown again.
          </label>
          <div className="flex min-w-0 gap-2">
            <input id={`${id}-link`} readOnly value={made.link} onFocus={(e) => e.target.select()} className={`${INPUT} flex-1 font-mono`} />
            <button type="button" onClick={copy} className="btn-text">{copied ? "Copied" : "Copy link"}</button>
          </div>
          <span aria-live="polite" className="sr-only">{copied ? "Invite link copied" : ""}</span>
        </div>
      )}
    </Section>
  );
}
