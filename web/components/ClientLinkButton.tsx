"use client";

// 'Copy client link' (#452): POST /api/client-links mints a signed reply link (#400) for this case. With
// sign-in off the route 404s — every page is already open — so the button hides itself for good.
import { useState } from "react";

export default function ClientLinkButton({ client, kase }: { client: string; kase: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "gone">("idle");
  const [err, setErr] = useState("");
  const [expires, setExpires] = useState("");
  if (state === "gone") return null;
  const issue = async () => {
    setState("busy"); setErr("");
    try {
      const r = await fetch("/api/client-links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client, case: kase }) });
      const j = await r.json().catch(() => null);
      if (r.status === 404) { setState("gone"); return; }
      if (!r.ok) { setErr(j?.error ?? `The link could not be made (${r.status})`); setState("idle"); return; }
      try {
        await navigator.clipboard.writeText(j.url);
        setState("done");
        if (typeof j.expires === "string") setExpires(new Date(j.expires).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
      } catch {
        setErr("The link could not be copied"); setState("idle");
      }
    } catch {
      setErr("The link request could not be sent"); setState("idle");
    }
  };
  return (
    <p className="mt-3 text-caption">
      <button type="button" className="btn-text px-0!" disabled={state === "busy"} onClick={issue}>
        {state === "busy" ? "Making the link" : state === "done" ? "Link copied" : "Copy client link"}
      </button>
      {state === "done" && expires && <span className="text-muted"> — works until {expires}</span>}
      {err && <span role="alert" className="text-alert"> {err}</span>}
    </p>
  );
}
