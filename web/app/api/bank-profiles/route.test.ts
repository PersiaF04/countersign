// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { firm } from "../../../lib/firm";
import { POST as inspect } from "../uploads/inspect/route";
import { POST } from "./route";

const MAPPING = { id: "test-bank", match: ["Posted", "Memo", "Value"], date: { column: "Posted", format: "%d/%m/%Y" }, amount: { column: "Value" }, description: "Memo" };
let dir: string;
let store: ReturnType<typeof memoryAuthStore>;

const save = (profile: unknown, who = "rev") => POST(new Request("https://cs.test/api/bank-profiles", {
  method: "POST", headers: { "content-type": "application/json", cookie: `__Host-cs_session=${who}` }, body: JSON.stringify({ profile }),
}));

async function upload(text: string) {
  const form = new FormData();
  form.set("file", new File([text], "statement.csv"));
  const multipart = new Request("https://cs.test/", { method: "POST", body: form });
  const body = await multipart.arrayBuffer();
  const headers = { "content-type": multipart.headers.get("content-type")!, "content-length": String(body.byteLength), cookie: "__Host-cs_session=rev" };
  return (await inspect(new Request("https://cs.test/api/uploads/inspect", { method: "POST", body, headers }))).json();
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "profiles-save-"));
  vi.stubEnv("COUNTERSIGN_PROFILES_DIR", dir);
  vi.stubEnv("COUNTERSIGN_AUTH", "1");
  store = memoryAuthStore();
  for (const [id, role] of [["rev", "reviewer"], ["prep", "preparer"]] as const) {
    store.putUser({ id, firmId: firm.id, name: id, role, createdAt: "" });
    store.putSession({ tokenHash: sha256(id), userId: id, firmId: firm.id, expiresAt: "2999-01-01T00:00:00Z" });
  }
  setAuthStore(store);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("POST /api/bank-profiles (the real engine)", () => {
  it("saves a reviewer's mapping for the firm, audits it, and the same layout parses on re-upload", async () => {
    const csv = "Posted,Memo,Value\n03/10/2026,LONDON DIRECT,-47.99\n";
    expect(await upload(csv)).toMatchObject({ unknown: true });
    const res = await save(MAPPING);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ profile: MAPPING, origin: "firm" });
    expect(fs.existsSync(path.join(dir, firm.id, "test-bank.json"))).toBe(true);
    expect(store.listAudit(firm.id)[0]).toMatchObject({ action: "bank_profile_saved", target: "test-bank", userId: "rev" });
    expect(await upload(csv)).toEqual({ profile: MAPPING, origin: "firm", rows: 1 });
  });

  it("refuses a preparer, a mapping that fails the schema, and a built-in id, writing nothing", async () => {
    expect((await save(MAPPING, "prep")).status).toBe(403);
    const res = await save({ ...MAPPING, description: "Narrative" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^description: /);
    expect((await save({ ...MAPPING, id: "format-a" })).status).toBe(409);
    expect((await save(null)).status).toBe(400);
    expect(fs.existsSync(path.join(dir, firm.id))).toBe(false);
    expect(store.listAudit(firm.id)).toEqual([]);
  });

  it("refuses everyone with sign-in off, so an anonymous caller can't replace the firm's mappings (#492 review)", async () => {
    vi.stubEnv("COUNTERSIGN_AUTH", "");
    expect((await save(MAPPING)).status).toBe(404);
    expect(fs.existsSync(path.join(dir, firm.id))).toBe(false);
  });
});
