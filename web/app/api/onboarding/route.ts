// /api/onboarding (#458): the onboarding checklist kept firm-wide in the audit log (docs/auth.md "Onboarding record").
// Each step and `activated` are written once per firm; `case_open` on every open of one of the firm's cases.
import { NextResponse } from "next/server";

import { guard, recordAudit, sees, type Caller } from "../../../lib/auth/guard";
import { authStore } from "../../../lib/auth/store";
import { loadedFirm } from "../../../lib/engineOutput";
import { STEP_IDS, onboardingState, type OnboardingState } from "../../../lib/onboarding";
import { serverCases } from "../cases/caseJson";

export const dynamic = "force-dynamic";

const LAST = STEP_IDS[STEP_IDS.length - 1];
const OFF: OnboardingState = { recorded: false, steps: [], activated: null };
const state = (who: Exclude<Caller, { open: true }>) => onboardingState(authStore().listAudit(who.firmId));

export async function GET(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  return NextResponse.json(who.open ? OFF : state(who));
}

export async function POST(req: Request) {
  const who = guard(req);
  if (who instanceof Response) return who;
  const body = await req.json().catch(() => null);
  const step = body?.step, opened = body?.case;
  if (typeof step !== "string" || !STEP_IDS.includes(step)) return NextResponse.json({ error: `step must be one of ${STEP_IDS.join(", ")}` }, { status: 400 });
  if (opened !== undefined && (typeof opened !== "string" || !sees(who, loadedFirm(false).firmId) || !serverCases(who.open).some((c) => c.id === opened))) {
    return NextResponse.json({ error: "unknown case" }, { status: 404 });
  }
  if (who.open) return NextResponse.json(OFF);
  if (opened) recordAudit(who, "case_open", `case:${opened}`);
  const before = state(who);
  if (!before.steps.some((s) => s.id === step)) recordAudit(who, "onboarding_step_completed", step);
  if (step === LAST && before.activated === null) recordAudit(who, "activated", who.firmId);
  return NextResponse.json(state(who));
}
