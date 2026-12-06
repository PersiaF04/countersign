// Throwaway local n8n for integration tests: no Cloud, credentials or publishing; temp folder, loopback, telemetry off.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

export const N8N_VERSION = "1.123.102"; // last 1.x line: runs on Node 20-24 and knows every node type in the exports
export const PORT = Number(process.env.N8N_TEST_PORT ?? 4100); // allocated to this contract by the swarm planner
export const RUNTIME_DIR = process.env.N8N_RUNTIME_DIR ?? join(homedir(), ".cache", `n8n-runtime-${N8N_VERSION}`);
const win = process.platform === "win32", bin = join(RUNTIME_DIR, "node_modules", "n8n", "bin", "n8n");
// Pinned npm install into a reusable folder (npx loses the bin when n8n's peer ranges conflict).
export const installRuntime = () => (existsSync(bin) || execFileSync("npm", ["install", "--prefix", RUNTIME_DIR,
  "--no-audit", "--no-fund", "--omit=dev", "--legacy-peer-deps", `n8n@${N8N_VERSION}`],
  { shell: win, stdio: "pipe", maxBuffer: 1 << 26, timeout: 600_000 }), bin);
export async function startRuntime({ port = PORT, timeoutMs = 240_000 } = {}) {
  const home = mkdtempSync(join(tmpdir(), "n8n-runtime-")), url = `http://127.0.0.1:${port}`;
  const { NODE_TEST_CONTEXT, ...base } = process.env; // n8n must not run as a node:test child
  const env = { ...base, N8N_USER_FOLDER: home, N8N_PORT: String(port), N8N_LISTEN_ADDRESS: "127.0.0.1",
    N8N_ENCRYPTION_KEY: randomBytes(24).toString("hex"), N8N_DIAGNOSTICS_ENABLED: "false",
    N8N_VERSION_NOTIFICATIONS_ENABLED: "false", N8N_PERSONALIZATION_ENABLED: "false", N8N_HIRING_BANNER_ENABLED: "false" };
  const child = spawn(process.env.N8N_NODE ?? process.execPath, [installRuntime(), "start"], { env, detached: !win, stdio: ["ignore", "pipe", "pipe"] });
  let log = "", exited = false;
  child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  child.on("exit", (code, signal) => { exited = `exited ${code ?? signal}`; });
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
