// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256 } from "../../../../../lib/auth/store";
import type { Role } from "../../../../../lib/auth/types";
import { firm } from "../../../../../lib/firm";
import { GET } from "./route";

const get = (client: string, file: string, who?: string) =>
  GET(new Request(`https://cs.test/api/clients/${client}/${file}`, { headers: who ? { cookie: `__Host-cs_session=${who}` } : {} }),
    { params: Promise.resolve({ client, file }) });
const body = async (r: Promise<Response>) => (await r).json();
const committed = (client: string, f: string) => JSON.parse(fs.readFileSync(path.join("public", "data", client, f), "utf8"));

let out: string;
const write = (client: string, f: string, data: unknown) => {
  fs.mkdirSync(path.join(out, client), { recursive: true });
  fs.writeFileSync(path.join(out, client, f), typeof data === "string" ? data : JSON.stringify(data));
};

beforeEach(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), "engine-out-"));
  const store = memoryAuthStore();
  const add = (token: string, firmId: string, role: Role) => {
    store.putUser({ id: token, firmId, name: token, role, createdAt: "" });
    store.putSession({ tokenHash: sha256(token), userId: token, firmId, expiresAt: "2999-01-01T00:00:00Z" });
  };
  add("prep", firm.id, "preparer");
  add("rev", firm.id, "reviewer");
  add("other", "firm-b", "owner");
  setAuthStore(store);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
  fs.rmSync(out, { recursive: true, force: true });
});

describe("GET /api/clients/:client/:file, auth off", () => {
  it("serves the sample firm's committed output whatever COUNTERSIGN_OUT says", async () => {
    vi.stubEnv("COUNTERSIGN_OUT", out);
    write("larkhall", "catches.json", []);
    expect(await body(get("larkhall", "catches"))).toEqual(committed("larkhall", "catches.json"));
    const run = await body(get("larkhall", "payment-run"));
    expect(run.summary).toEqual(committed("larkhall", "payment_run.json").summary);
    expect(run.heldCsv).toBe(fs.readFileSync("public/data/larkhall/payment_run_held.csv", "utf8"));
  });

  it("answers 404 for an unknown file, an unknown client or a path", async () => {
    expect((await get("larkhall", "deal")).status).toBe(404);
    expect((await get("nobody", "catches")).status).toBe(404);
    expect((await get("..", "catches")).status).toBe(404);
    expect((await get("hughes", "catches")).status).toBe(404); // a client the engine hasn't run
  });
});

describe("GET /api/clients/:client/:file, COUNTERSIGN_AUTH=1", () => {
  beforeEach(() => {
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    vi.stubEnv("COUNTERSIGN_OUT", out);
  });

  it("needs a session and lets any role of the firm read, with no-store", async () => {
    write("carter", "catches.json", [{ id: "x", severity: "red", title: "t", detail: "d" }]);
    expect((await get("carter", "catches")).status).toBe(401);
    for (const who of ["prep", "rev"]) {
      const res = await get("carter", "catches", who);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("answers another firm 404, the same as a missing file", async () => {
    write("carter", "catches.json", []);
    expect((await get("carter", "catches", "other")).status).toBe(404);
    expect((await get("larkhall", "catches", "rev")).status).toBe(404);
  });

  it("reads the file fresh on every request, with no rebuild", async () => {
    write("larkhall", "catches.json", [{ id: "a" }]);
    expect((await body(get("larkhall", "catches", "rev"))).map((c: { id: string }) => c.id)).toEqual(["a"]);
    write("larkhall", "catches.json", [{ id: "a" }, { id: "b" }]);
    expect((await body(get("larkhall", "catches", "rev"))).map((c: { id: string }) => c.id)).toEqual(["a", "b"]);
    write("larkhall", "payment_run.json", { schemaVersion: 1 });
    expect(await body(get("larkhall", "payment-run", "rev"))).toEqual({ schemaVersion: 1, heldCsv: "" });
  });

  it("never serves a firm's output from web/public", async () => {
    vi.stubEnv("COUNTERSIGN_OUT", "public/data");
    expect((await get("larkhall", "catches", "rev")).status).toBe(503);
    vi.stubEnv("COUNTERSIGN_OUT", "");
    vi.stubEnv("COUNTERSIGN_FIRM", path.relative("..", writeFirm()));
    expect((await get("larkhall", "catches", "rev")).status).toBe(503);
  });
});

/** A real (non-sample) firm with the same id, so the session passes and only the output folder is missing. */
function writeFirm() {
  const dir = path.join(out, "firm");
  fs.mkdirSync(path.join(dir, "clients", "larkhall"), { recursive: true });
  fs.writeFileSync(path.join(dir, "clients", "larkhall", "client.json"), "{}");
  fs.writeFileSync(path.join(dir, "firm.json"), JSON.stringify({ schemaVersion: 1, id: firm.id }));
  return path.join(dir, "firm.json");
}
