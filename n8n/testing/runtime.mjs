// Starts a throwaway local n8n for integration tests. No Cloud account, credentials or publishing:
// a temp user folder, a random encryption key, loopback only, telemetry off.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

export const N8N_VERSION = "1.123.102"; // last 1.x line: runs on Node 20-24 and knows every node type in the exports
export const PORT = Number(process.env.N8N_TEST_PORT ?? 4100); // allocated to this contract by the swarm planner
const win = process.platform === "win32";
const npx = (args, opts) => spawn("npx", ["--yes", `n8n@${N8N_VERSION}`, ...args], { shell: win, ...opts });

export async function startRuntime({ port = PORT, timeoutMs = 240_000 } = {}) {
  const home = mkdtempSync(join(tmpdir(), "n8n-runtime-"));
  const { NODE_TEST_CONTEXT, ...base } = process.env; // n8n must not run as a node:test child
  const env = { ...base, N8N_USER_FOLDER: home, N8N_PORT: String(port), N8N_LISTEN_ADDRESS: "127.0.0.1",
    N8N_ENCRYPTION_KEY: randomBytes(24).toString("hex"), N8N_DIAGNOSTICS_ENABLED: "false",
    N8N_VERSION_NOTIFICATIONS_ENABLED: "false", N8N_PERSONALIZATION_ENABLED: "false", N8N_HIRING_BANNER_ENABLED: "false" };
  const child = npx(["start"], { env, detached: !win, stdio: ["ignore", "pipe", "pipe"] });
  let log = "", exited = false;
  child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  child.on("exit", (code, signal) => { exited = `exited ${code ?? signal}`; });
  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    if (!exited) try { win ? execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"]) : process.kill(-child.pid, "SIGTERM"); } catch {}
    try { rmSync(home, { recursive: true, force: true }); } catch {}
  };
  for (const end = Date.now() + timeoutMs; Date.now() < end && !exited;) {
    const health = await fetch(`${url}/healthz/readiness`).then((r) => r.ok && r.json(), () => null);
    if (health) return { url, port, version: N8N_VERSION, health, stop };
    await new Promise((r) => setTimeout(r, 1000));
  }
  stop();
  throw new Error(`n8n ${N8N_VERSION} not ready on ${url} (${exited || "timeout"})\n${log.replace(/^npm warn.*\n/gm, "").slice(-3000)}`);
}
