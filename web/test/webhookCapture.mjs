// Test-only n8n stand-in on 127.0.0.1:$WEBHOOK_PORT (default 4100). Not real client delivery.
// POST <path> records {path, body}; GET /__captured reads; POST /__reset clears; GET /__health.
import { createServer } from "node:http";

let captured = [];
const send = (res, status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (req.method === "GET" && path === "/__health") return send(res, 200, { ok: true });
    if (req.method === "GET" && path === "/__captured") return send(res, 200, captured);
    if (req.method === "POST" && path === "/__reset") return (captured = []), send(res, 200, { ok: true });
    if (req.method !== "POST") return send(res, 405, { error: "POST only" });
    try {
      captured.push({ path, body: JSON.parse(Buffer.concat(chunks).toString("utf8") || "null") });
    } catch {
      return send(res, 400, { error: "invalid json" });
    }
    send(res, 200, { stored: true, id: captured.length });
  });
}).listen(Number(process.env.WEBHOOK_PORT ?? 4100), "127.0.0.1");
