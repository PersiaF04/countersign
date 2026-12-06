// Error alert: one bounded line per failed execution, from the n8n Error Trigger payload.

export const MAX_LEN = 300;

const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const oneLine = (s) => str(s).replace(/\s+/g, " ").trim();

/** Truncate to `max` characters, ending with "…" when cut. */
export function truncate(text, max = MAX_LEN) {
  const s = str(text);
  return s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1))}…`;
}

/** payload: Error Trigger json `{ execution: { error, lastNodeExecuted, url }, workflow: { name } }`,
 *  `{ trigger: { error }, workflow }` when the failed workflow's trigger errored, or just the execution. Returns "workflow: node failed — message", ≤ MAX_LEN chars. Never throws. */
export function formatError(payload) {
  const p = payload && typeof payload === "object" ? payload : {};
  const exec = [p.execution, p.trigger].find((v) => v && typeof v === "object") ?? p;
  const err = exec.error && typeof exec.error === "object" ? exec.error : { message: exec.error };
  const workflow = oneLine(p.workflow?.name ?? exec.workflow?.name) || "Unknown workflow";
  const node = oneLine(exec.lastNodeExecuted ?? err.node?.name) || "unknown node";
  const message = oneLine(err.message ?? err.description) || "no error message";
  return truncate(`${workflow}: ${node} failed — ${message}`);
}
