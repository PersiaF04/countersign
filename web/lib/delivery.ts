// Can a countersigned reply actually reach this client? (#276) The sign-off button promises a send only when
// the client has a channel, the delivery webhook is set and n8n answers its health check. N8N_DECISION_WEBHOOK
// is not enough: it points at the decision log, which stores the decision and sends nothing.
import { firm, type DeliveryChannel, type Firm } from "./firm";

export type DeliveryStatus = { channel: DeliveryChannel | null; ready: boolean; reason: string };

/** Channels the delivery workflow (n8n/countersigned-to-client.json) sends on today. */
const SENDS_ON: DeliveryChannel[] = ["telegram"];
const LABEL: Record<DeliveryChannel, string> = { telegram: "Telegram", whatsapp: "WhatsApp", email: "email" };
const TTL_MS = 60_000;
const TIMEOUT_MS = 1_500;

let health: { origin: string; ok: boolean; at: number } | undefined;
/** Test hook: forget the cached health check. */
export const resetHealthCache = () => { health = undefined; };

// n8n serves /healthz at the instance root; the webhook URL tells us where that is. Cached for 60s per origin.
async function reachable(hook: string, now: number): Promise<boolean> {
  let origin: string;
  try { origin = new URL(hook).origin; } catch { return false; }
  if (health && health.origin === origin && now - health.at < TTL_MS) return health.ok;
  let ok = false;
  try {
    const res = await fetch(`${origin}/healthz`, { method: "GET", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    ok = res.ok;
  } catch {
    ok = false;
  }
  health = { origin, ok, at: now };
  return ok;
}

/** `who` is the name the reason uses, e.g. the client contact's first name. No URL or secret goes in the result. */
export async function deliveryStatus(clientId: string, who: string, opts: { firm?: Firm; hook?: string; now?: number } = {}): Promise<DeliveryStatus> {
  const f = opts.firm ?? firm;
  const channel = f.clientChannels?.[clientId] ?? null;
  if (!channel) return { channel: null, ready: false, reason: `Sending isn't set up for ${who} yet: no channel` };
  if (!f.channels.includes(channel)) return { channel, ready: false, reason: `Sending isn't set up for ${who} yet: the firm hasn't connected ${LABEL[channel]}` };
  if (!SENDS_ON.includes(channel)) return { channel, ready: false, reason: `Sending to ${who} by ${LABEL[channel]} isn't available yet` };
  const hook = "hook" in opts ? opts.hook : process.env.N8N_DELIVERY_WEBHOOK;
  if (!hook) return { channel, ready: false, reason: "Sending isn't set up yet: the delivery service isn't connected" };
  if (!(await reachable(hook, opts.now ?? Date.now()))) return { channel, ready: false, reason: "The delivery service isn't reachable" };
  return { channel, ready: true, reason: `Ready to send to ${who} by ${LABEL[channel]}` };
}
