"use client";

// Getting-started checklist (#209). Steps tick from what the firm's files show; the case visit and "Skip for now" are
// kept in this browser's localStorage, as there is no events store yet. Events go out as a window event.
import { useEffect, useState } from "react";
import type { Source } from "../lib/deal";
import { checklist, onboardingEvents, type OnboardingFacts, type OnboardingState, type Step } from "../lib/onboarding";
import { sourceUrl } from "../lib/sourceLink";

export const ONBOARDING_EVENT = "countersign:onboarding";
const KEY = { opened: "countersign.onboarding.case-opened", done: "countersign.onboarding.done", skipped: "countersign.onboarding.skipped" };
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return undefined; } }; // undefined: storage off
const put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch { return false; } };

/** Mounted on a case page: records that a checked case was opened — firm-wide via /api/onboarding when
 * sign-in is on (a `case_open` audit row each open), and in this browser as the sign-in-off fallback. */
export function CaseVisit({ caseId }: { caseId?: string }) {
  useEffect(() => {
    put(KEY.opened, "1");
    if (!caseId) return;
    fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step: "case", case: caseId }) }).catch(() => {});
  }, [caseId]);
  return null;
}

const srcUrl = (s: Source) => sourceUrl(s) ?? undefined; // no href (plain text) for a source from another pack
const PILL: Record<Step["state"], [string, string]> = { done: ["ok", "Done"], todo: ["", "To do"], unrecorded: ["pending", "Not recorded"] };
const link = "underline decoration-line underline-offset-4 hover:text-ink";

/** `onDesk`: skippable, and gone once skipped or complete. Elsewhere it stays, with a way back to the desk. */
export default function OnboardingChecklist({ facts, onDesk = false }: { facts: OnboardingFacts; onDesk?: boolean }) {
  const [opened, setOpened] = useState(facts.casesOpened);
  const [skipped, setSkipped] = useState(false);
  const [ready, setReady] = useState(false);
  const [serverSteps, setServerSteps] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const o = get(KEY.opened);
    setOpened(o === undefined ? null : o === "1");
    setSkipped(get(KEY.skipped) === "1");
    setReady(o !== undefined);
  }, []);
  // The firm's record survives a new browser (#458); {recorded:false} with sign-in off keeps this browser's state.
  useEffect(() => {
    fetch("/api/onboarding").then((r) => (r.ok ? r.json() : null)).then((j: OnboardingState | null) => {
      if (!j?.recorded) return;
      setServerSteps(new Set(j.steps.map((s) => s.id)));
      if (j.steps.some((s) => s.id === "case")) setOpened(true);
    }).catch(() => {});
  }, []);
  const steps = checklist({ ...facts, casesOpened: opened }).map((s) => (serverSteps.has(s.id) ? { ...s, state: "done" as const } : s));
  const doneIds = steps.filter((s) => s.state === "done").map((s) => s.id);
  useEffect(() => {
    if (!ready) return;
    const was = (get(KEY.done) ?? "").split(",").filter(Boolean).map((id): Step => ({ id, label: id, state: "done" }));
    const events = onboardingEvents(was, steps);
    if (events.length && put(KEY.done, doneIds.join(","))) events.forEach((e) => window.dispatchEvent(new CustomEvent(ONBOARDING_EVENT, { detail: e })));
    steps.filter((s) => s.state === "done" && !serverSteps.has(s.id)).forEach((s) => {
      fetch("/api/onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step: s.id }) })
        .then((r) => (r.ok ? r.json() : null)).then((j: OnboardingState | null) => {
          if (j?.recorded) setServerSteps(new Set(j.steps.map((x) => x.id)));
        }).catch(() => {});
    });
  }, [ready, doneIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const skip = (v: boolean) => { put(KEY.skipped, v ? "1" : null); setSkipped(v); };
  if (onDesk && (skipped || doneIds.length === steps.length)) return null;
  return (
    <section aria-labelledby="onboarding" className="on-dark card flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="onboarding" className="card-title">Getting started</h2>
        <span className="num text-caption text-muted">{doneIds.length} of {steps.length} done</span>
      </div>
      <ol className="flex flex-col">
        {steps.map((s, i) => (
          <li key={s.id} className="flex min-w-0 flex-col gap-1 border-b border-line py-2 last:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body text-ink"><span className="num text-muted">{i + 1}. </span>{s.label}</span>
              <span className={`pill ${PILL[s.state][0]}`}>{PILL[s.state][1]}</span>
            </div>
            {s.source && <a className={`text-caption text-muted ${link}`} href={srcUrl(s.source)}>Read: {s.source.file.split("/").pop()}</a>}
            {s.href && <a className={`text-caption text-muted ${link}`} href={s.href}>Open the first checked case</a>}
            {s.state !== "done" && s.blocked && <p className="text-caption text-muted">{s.blocked}</p>}
          </li>
        ))}
      </ol>
      {opened === null && <p className="text-caption text-muted">This browser doesn&apos;t keep settings, so a skip lasts this page only.</p>}
      {onDesk && <button type="button" className="btn-text self-start px-0!" onClick={() => skip(true)}>Skip for now</button>}
      {!onDesk && skipped && (
        <p className="flex flex-wrap items-center gap-x-2 text-caption text-muted">
          Skipped on the desk.<button type="button" className="btn-text px-0!" onClick={() => skip(false)}>Show it on the desk again</button>
        </p>
      )}
    </section>
  );
}
