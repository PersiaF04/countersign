// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256 } from "../../../../lib/auth/store";
import type { InspectResponse } from "../../../../lib/bankProfiles";
import { firm } from "../../../../lib/firm";
import { POST } from "./route";

const CSV = "Posted,Memo,Value\n03/10/2026,LONDON DIRECT,-47.99\n";
const MAPPING = { id: "test-bank", match: ["Posted", "Memo", "Value"], date: { column: "Posted", format: "%d/%m/%Y" }, amount: { column: "Value" }, description: "Memo" };
let dir: string;

async function inspect(text: string | Uint8Array<ArrayBuffer>, name = "statement.csv", cookie?: string) {
  const form = new FormData();
  form.set("file", new File([text], name));
  const multipart = new Request("https://cs.test/", { method: "POST", body: form });
  const body = await multipart.arrayBuffer();
  const headers = { "content-type": multipart.headers.get("content-type")!, "content-length": String(body.byteLength), ...(cookie && { cookie }) };
  const res = await POST(new Request("https://cs.test/api/uploads/inspect", { method: "POST", body, headers }));
  return { status: res.status, out: (await res.json()) as InspectResponse & { error?: string } };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "profiles-test-"));
  vi.stubEnv("COUNTERSIGN_PROFILES_DIR", dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("POST /api/uploads/inspect (the real engine)", () => {
  it("names the built-in profile that fits and counts the rows it parsed", async () => {
    const pack = new Uint8Array(fs.readFileSync(path.resolve(process.cwd(), "../samples/keane-keith/pack/clients/larkhall/bank/2026-10.csv")));
    const { status, out } = await inspect(pack);
    expect(status).toBe(200);
    expect(out).toMatchObject({ origin: "builtin", profile: { id: "format-a" } });
    expect((out as { rows: number }).rows).toBeGreaterThan(0);
  });

  it("answers an unknown layout with its headers and sample rows, and a firm's saved mapping fits next time", async () => {
    expect(await inspect(CSV)).toEqual({ status: 200, out: { unknown: true, headers: ["Posted", "Memo", "Value"], sample_rows: [["03/10/2026", "LONDON DIRECT", "-47.99"]] } });
    fs.mkdirSync(path.join(dir, firm.id));
    fs.writeFileSync(path.join(dir, firm.id, "test-bank.json"), JSON.stringify(MAPPING));
    expect(await inspect(CSV)).toEqual({ status: 200, out: { profile: MAPPING, origin: "firm", rows: 1 } });
  });

  it("never uses another firm's mapping", async () => {
    fs.mkdirSync(path.join(dir, firm.id));
    fs.writeFileSync(path.join(dir, firm.id, "test-bank.json"), JSON.stringify(MAPPING));
    const store = memoryAuthStore();
    store.putUser({ id: "o", firmId: "firm-b", name: "Other", role: "preparer", createdAt: "" });
    store.putSession({ tokenHash: sha256("o"), userId: "o", firmId: "firm-b", expiresAt: "2999-01-01T00:00:00Z" });
    setAuthStore(store);
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    expect((await inspect(CSV)).status).toBe(401);
    expect((await inspect(CSV, "s.csv", "__Host-cs_session=o")).out).toMatchObject({ unknown: true });
  });

  it("refuses a file that is not a CSV", async () => {
    expect((await inspect("%PDF-1.7", "statement.pdf")).status).toBe(415);
  });
});
