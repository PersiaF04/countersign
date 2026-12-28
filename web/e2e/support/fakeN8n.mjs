// A stand-in for n8n's countersigned webhook (#580): records each delivery so mirror specs can check what
// would have gone to Telegram. Plain node:http, no n8n and no network.
import { createServer } from "node:http";

const port = Number(process.env.FAKE_N8N_PORT ?? 4100);
const secret = process.env.FAKE_N8N_SECRET ?? "";
const calls = [];
const MODES = ["ok", "refuse", "down"];
let mode = "ok"; // set by POST /__mode; DELETE /__calls sets it back to "ok"

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (req.method === "POST" && url.pathname === "/__mode") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let next;
      try {
        next = JSON.parse(raw || "{}").mode;
      } catch {}
      if (!MODES.includes(next)) return send(res, 400, { error: `mode must be one of ${MODES.join(", ")}` });
      mode = next;
      send(res, 200, { mode });
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/healthz") return mode === "down" ? send(res, 503, { ok: false }) : send(res, 200, { ok: true });
  if (url.pathname === "/__calls") {
    if (req.method === "GET") return send(res, 200, calls);
    if (req.method === "DELETE") return calls.splice(0), (mode = "ok"), send(res, 200, { ok: true });
  }
  if (req.method === "POST" && url.pathname === "/webhook/countersigned") {
    if (mode === "down") return send(res, 503, { error: "fake n8n is down" });
    if (!secret || req.headers["x-countersign-secret"] !== secret) return send(res, 401, { error: "bad secret" });
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body;
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        return send(res, 400, { error: "bad json" });
      }
      calls.push(body);
      if (mode === "refuse") return send(res, 200, { deliver: false, reason: "no client chat" });
      if (body?.chat_id === undefined || body?.chat_id === null || body?.chat_id === "") return send(res, 200, { deliver: false, reason: "no client chat" });
      send(res, 200, { status: "delivered", execution_id: `fake-${calls.length}` });
    });
    return;
  }
  send(res, 404, { error: "not found" });
}).listen(port, "127.0.0.1", () => console.log(`fake n8n on http://127.0.0.1:${port}`));
