// A stand-in for n8n's countersigned webhook (#580): records each delivery so mirror specs can check what
// would have gone to Telegram. Plain node:http, no n8n and no network.
// Test-only control: POST /__respond {status, body} scripts the next webhook answer once, then back to normal.
import { createServer } from "node:http";

const port = Number(process.env.FAKE_N8N_PORT ?? 4102); // 4100 is n8n/testing/runtime.mjs, 4101 the mirror app
const secret = process.env.FAKE_N8N_SECRET ?? "";
const calls = [];
let scripted = null;

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const readJson = (req, res, then) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    let body;
    try {
      body = JSON.parse(raw || "{}");
    } catch {
      return send(res, 400, { error: "bad json" });
    }
    then(body);
  });
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/healthz") return send(res, 200, { ok: true });
  if (url.pathname === "/__calls") {
    if (req.method === "GET") return send(res, 200, calls);
    if (req.method === "DELETE") return calls.splice(0), (scripted = null), send(res, 200, { ok: true });
  }
  if (req.method === "POST" && url.pathname === "/__respond") {
    return readJson(req, res, ({ status = 200, body = {} }) => ((scripted = { status: Number(status), body }), send(res, 200, { ok: true })));
  }
  if (req.method === "POST" && url.pathname === "/webhook/countersigned") {
    const authed = Boolean(secret) && req.headers["x-countersign-secret"] === secret;
    return readJson(req, res, (body) => {
      calls.push({ ...body, authed });
      if (!authed) return send(res, 401, { error: "bad secret" });
      if (scripted) {
        const { status, body: answer } = scripted;
        scripted = null;
        return send(res, status, answer);
      }
      if (body?.chat_id === undefined || body?.chat_id === null || body?.chat_id === "") return send(res, 200, { deliver: false, reason: "no client chat" });
      send(res, 200, { status: "delivered", execution_id: `fake-${calls.length}` });
    });
  }
  send(res, 404, { error: "not found" });
}).listen(port, "127.0.0.1", () => console.log(`fake n8n on http://127.0.0.1:${port}`));
