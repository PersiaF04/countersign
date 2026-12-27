// Checks before live sending (#580). Shared shape only for now; later contracts fill in the checks.
import type { Firm } from "./firm";
import type { PreflightId } from "./liveMode";

export type { PreflightId };
export type PreflightCheck = { id: PreflightId; ok: boolean; detail: string };

export function preflight(env: Record<string, string | undefined>, firm: Firm): PreflightCheck[] {
  void env;
  void firm;
  return [];
}
