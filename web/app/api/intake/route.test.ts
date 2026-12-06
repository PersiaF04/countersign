// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { firm } from "../../../lib/firm";
import { INBOX, MAX_BYTES, type IntakeResponse } from "../../../lib/intake";
import { POST } from "./route";

const PDF = new TextEncoder().encode("%PDF-1.7 receipt");
let store: string;

async function post(fields: Record<string, string> = {}, file: Blob = new Blob([PDF]), name = "receipt.pdf", cookie?: string) {
  const form = new FormData();
  form.set("file", new File([file], name));
  for (const [k, v] of Object.entries({ channel: "whatsapp", sender: "+447700900001", received_at: "2026-12-06T10:00:00Z", ...fields })) form.set(k, v);
  const multipart = new Request("https://cs.test/", { method: "POST", body: form }); // as a client sends it, with its length
  const body = await multipart.arrayBuffer();
  const headers = { "content-type": multipart.headers.get("content-type")!, "content-length": String(body.byteLength), ...(cookie && { cookie }) };
  return POST(new Request("https://cs.test/api/intake", { method: "POST", body, headers }));
}

beforeEach(() => {
  store = fs.mkdtempSync(path.join(os.tmpdir(), "intake-test-"));
  vi.stubEnv("COUNTERSIGN_EVIDENCE_DIR", store);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
  fs.rmSync(store, { recursive: true, force: true });
});

describe("POST /api/intake (the real engine on a temp file store)", () => {
  it("refuses a file over 10 MB with 413", async () => {
    expect((await post({}, new Blob([new Uint8Array(MAX_BYTES + 1)]))).status).toBe(413);
  });

  it("refuses a type off the allow-list, or bytes that disagree with the name, with 415", async () => {
    expect((await post({}, new Blob(["MZ"]), "tool.exe")).status).toBe(415);
    expect((await post({}, new Blob([PDF]), "photo.jpg")).status).toBe(415);
  });

  it("refuses bad fields with 400", async () => {
    expect((await post({ channel: "fax" })).status).toBe(400);
    expect((await post({ received_at: "yesterday" })).status).toBe(400);
    expect((await post({ client: "nobody" })).status).toBe(400);
    expect((await post({ read: '{"amount_pence": -1}' })).status).toBe(400);
  });

  it("neutralises path traversal in the filename", async () => {
    const res = await post({}, new Blob([PDF]), "../../../escape.pdf");
    expect(res.status).toBe(200);
    const out = (await res.json()) as IntakeResponse;
    expect(out.stored.path).toBe(`${firm.id}/${INBOX}/${out.stored.hash}.pdf`);
    expect(fs.existsSync(path.resolve(store, "../../../escape.pdf"))).toBe(false);
  });

  it("stores the same bytes once: the second post is duplicate:true with the same id", async () => {
    const first = (await (await post({ client: "larkhall" })).json()) as IntakeResponse;
    const again = (await (await post({ client: "larkhall", channel: "upload" }, new Blob([PDF]), "other.pdf")).json()) as IntakeResponse;
    expect([first.duplicate, again.duplicate, again.id]).toEqual([false, true, first.id]);
    expect(first.proposal).toEqual({ client: "larkhall", kind: "file" });
    expect(first.needs_review).toBe(true);
  });

  it("with COUNTERSIGN_DB keeps originals under COUNTERSIGN_FILES, where engine run keeps them (#339)", async () => {
    vi.stubEnv("COUNTERSIGN_DB", path.join(store, "c.db"));
    vi.stubEnv("COUNTERSIGN_FILES", path.join(store, "originals"));
    const out = (await (await post({ client: "larkhall" })).json()) as IntakeResponse;
    expect(fs.existsSync(path.join(store, "originals", firm.id, "larkhall", `${out.stored.hash}.pdf`))).toBe(true);
    expect(fs.existsSync(path.join(store, "c.db.files"))).toBe(false);
  });

  it("sends an unrouted file to _inbox, and passes a name or sender starting with '-' as a value", async () => {
    const out = (await (await post({ sender: "-x" }, new Blob([PDF]), "-r.pdf")).json()) as IntakeResponse;
    expect(out.proposal?.client).toBe(INBOX);
  });

  it("files under COUNTERSIGN_FIRM's firm and clients while auth is off", async () => {
    fs.mkdirSync(path.join(store, "acme", "clients", "oak"), { recursive: true });
    const acme = { schemaVersion: 1, id: "acme", name: "Acme", signOff: "", timezone: "Europe/London",
      reviewers: [{ id: "r", name: "R", role: "reviewer" }, { id: "p", name: "P", role: "preparer" }] }; // engine/firm.py needs both
    fs.writeFileSync(path.join(store, "acme", "firm.json"), JSON.stringify(acme));
    fs.writeFileSync(path.join(store, "acme", "clients", "oak", "client.json"), JSON.stringify({ id: "oak", firmId: "acme" }));
    vi.stubEnv("COUNTERSIGN_FIRM", path.join(store, "acme", "firm.json"));
    const out = (await (await post({ client: "oak" })).json()) as IntakeResponse;
    expect(out.stored.path.startsWith("acme/oak/")).toBe(true);
  });

  describe("with COUNTERSIGN_AUTH=1", () => {
    beforeEach(() => {
      vi.stubEnv("COUNTERSIGN_AUTH", "1");
      const auth = memoryAuthStore();
      auth.putUser({ id: "prep", firmId: "firm-b", name: "Prep", role: "preparer", createdAt: "" });
      auth.putSession({ tokenHash: sha256("prep"), userId: "prep", firmId: "firm-b", expiresAt: "2999-01-01T00:00:00Z" });
      setAuthStore(auth);
    });

    it("needs a session", async () => {
      expect((await post()).status).toBe(401);
    });

    it("lets a preparer post, filed under the session's firm", async () => {
      const res = await post({}, new Blob([PDF]), "receipt.pdf", "__Host-cs_session=prep");
      expect(res.status).toBe(200);
      expect(((await res.json()) as IntakeResponse).stored.path.startsWith("firm-b/_inbox/")).toBe(true);
    });
  });
});
