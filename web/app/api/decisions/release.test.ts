import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signClientLink } from "../../../lib/auth/clientLink";
import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { CASES } from "../../../lib/cases";
import { firm } from "../../../lib/firm";
import { fullyQualified } from "../../../lib/releases";
import { POST as issueLink } from "../client-links/route";
import { POST as clientReply } from "../client-reply/route";
import { GET, POST } from "./route";

// The Larkhall BCI-5549 hold; its payee's number on file is in web/public/data/larkhall/catches.json.
const RELEASE = { kind: "bank_change.released", catch_id: "bank_change.bluebell", phone_called: "020 7946 0320", note: "Spoke to Ann",
  new_account: "12-39-99 99887766" };
let store: ReturnType<typeof memoryAuthStore>;
const post = (body: object, token = "rev") =>
  POST(new Request("https://cs.test/api/decisions", {
    method: "POST", headers: { "content-type": "application/json", cookie: `__Host-cs_session=${token}` }, body: JSON.stringify(body),
  }));
const get = (token: string) => new Request("https://cs.test/api/decisions", { headers: { cookie: `__Host-cs_session=${token}` } });

describe("POST /api/decisions bank_change.released (#479)", () => {
  beforeEach(() => {
    store = memoryAuthStore();
    for (const role of ["owner", "reviewer", "preparer"] as const) {
      const id = role.slice(0, 3);
      store.putUser({ id, firmId: firm.id, name: `Fiona ${role}`, role, createdAt: "" });
      store.putSession({ tokenHash: sha256(id), userId: id, firmId: firm.id, expiresAt: "2999-01-01T00:00:00Z" });
    }
    setAuthStore(store);
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    vi.stubEnv("COUNTERSIGN_RELEASES", join(mkdtempSync(join(tmpdir(), "rel-")), "released.json"));
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("a release never calls out"); }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    setAuthStore(undefined);
  });

  it("a reviewer or owner releases the hold: written for the engine, audited, never delivered", async () => {
    for (const token of ["rev", "own"]) {
      const res = await post(RELEASE, token);
      expect(res.status).toBe(200);
      const out = await res.json();
      expect(out.persisted).toBe(true);
      expect(out.decision).toMatchObject({ ...RELEASE, item: "alert:bank_change.bluebell", by: `Fiona ${token === "rev" ? "reviewer" : "owner"}`,
        client_id: "larkhall", invoice: "BCI-5549", new_account: "12-39-99 99887766" }); // what the engine matches on
      expect(out.decision).not.toHaveProperty("delivery");
    }
    const file = JSON.parse(readFileSync(process.env.COUNTERSIGN_RELEASES!, "utf8"));
    expect(file.map((d: { catch_id: string }) => d.catch_id)).toEqual(["bank_change.bluebell", "bank_change.bluebell"]);
    const rows = store.listAudit(firm.id).filter((r) => r.action === "hold_released");
    expect(rows.map((r) => [r.userId, r.target, r.detail])).toEqual(expect.arrayContaining([
      ["rev", "bank_change.bluebell", "phone_called:020 7946 0320"], ["own", "bank_change.bluebell", "phone_called:020 7946 0320"]]));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a preparer, open mode, a wrong phone, a missing field, an unknown catch and a relative path", async () => {
    expect((await post(RELEASE, "pre")).status).toBe(403);
    vi.stubEnv("COUNTERSIGN_AUTH", "");
    expect((await post(RELEASE)).status).toBe(403);
    vi.stubEnv("COUNTERSIGN_AUTH", "1");
    expect((await post({ ...RELEASE, phone_called: "020 7000 0000" })).status).toBe(400);
    expect((await post({ ...RELEASE, note: "" })).status).toBe(400);
    expect((await post({ ...RELEASE, new_account: "" })).status).toBe(400);
    expect((await post({ ...RELEASE, catch_id: "vat.threshold" })).status).toBe(404);
    expect((await post({ ...RELEASE, client_id: "carter" })).status).toBe(404);
    expect(store.listAudit(firm.id).filter((r) => r.action === "hold_released")).toEqual([]);
    vi.stubEnv("COUNTERSIGN_RELEASES", "released.json"); // relative: web/ and the engine would read different files
    expect(await (await post(RELEASE)).json()).toMatchObject({ persisted: false, error: "COUNTERSIGN_RELEASES must be an absolute path" });
    // as Python reads it: a Windows path needs a drive or share, not just a root
    expect(["C:\\d\\r.json", "\\\\srv\\share\\r.json", "\\d\\r.json", "d\\r.json"].map((p) => fullyQualified(p, "win32")))
      .toEqual([true, true, false, false]);
    expect(["/d/r.json", "d/r.json"].map((p) => fullyQualified(p, "linux"))).toEqual([true, false]);
  });

  it("checks the catches the engine wrote last, with no rebuild (#496)", async () => {
    const out = mkdtempSync(join(tmpdir(), "out-"));
    vi.stubEnv("COUNTERSIGN_OUT", out);
    mkdirSync(join(out, "larkhall"));
    const hold = { id: "bank_change.new", kind: "bank_change", severity: "red", title: "t", detail: "d",
      invoice: "INV-1", known_phone: "020 7946 0001", new_account: "11-11-11 11111111" };
    const write = (cs: object[]) => writeFileSync(join(out, "larkhall", "catches.json"), JSON.stringify(cs));
    const release = { ...RELEASE, catch_id: hold.id, phone_called: hold.known_phone, new_account: hold.new_account };
    expect((await post(RELEASE)).status).toBe(404); // not in this output, though the build has it
    write([hold]);
    expect((await (await post(release)).json()).decision).toMatchObject({ client_id: "larkhall", invoice: "INV-1", new_account: "11-11-11 11111111" });
    write([{ ...hold, new_account: "22-22-22 22222222" }]); // a call about the old details doesn't release the new ones
    expect((await post(release)).status).toBe(409);
    expect((await (await post({ ...release, new_account: "22-22-22 22222222" })).json()).decision.new_account).toBe("22-22-22 22222222");
    write([{ ...hold, new_account: null }]); // an email said the details changed but gave none
    expect((await post(release)).status).toBe(409);
    expect((await (await post({ ...release, new_account: null })).json()).decision.new_account).toBeNull();
    write([hold]); // a null confirmation doesn't cover a hold that now names an account
    expect((await post({ ...release, new_account: null })).status).toBe(409);
    vi.stubEnv("COUNTERSIGN_OUT", join(process.cwd(), "public", "data"));
    expect((await post(release)).status).toBe(503);
  });

  it("lets a reviewer of the loaded non-sample firm decide and release, and not the sample firm's (#508)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "firm-")), out = join(dir, "out");
    mkdirSync(join(dir, "clients", "larkhall"), { recursive: true });
    mkdirSync(join(out, "larkhall"), { recursive: true });
    writeFileSync(join(dir, "firm.json"), JSON.stringify({ schemaVersion: 1, id: "acme" }));
    writeFileSync(join(dir, "clients", "larkhall", "client.json"), "{}");
    writeFileSync(join(out, "larkhall", "catches.json"), JSON.stringify([{ id: RELEASE.catch_id, kind: "bank_change",
      invoice: "BCI-5549", known_phone: RELEASE.phone_called, new_account: RELEASE.new_account }]));
    vi.stubEnv("COUNTERSIGN_FIRM", join(dir, "firm.json"));
    vi.stubEnv("COUNTERSIGN_OUT", out);
    store.putUser({ id: "acme", firmId: "acme", name: "Ada Acme", role: "reviewer", createdAt: "" });
    store.putSession({ tokenHash: sha256("acme"), userId: "acme", firmId: "acme", expiresAt: "2999-01-01T00:00:00Z" });
    expect((await post({ item: "deal", action: "hold", note: "waiting" }, "acme")).status).toBe(200);
    expect((await (await post(RELEASE, "acme")).json()).decision).toMatchObject({ by: "Ada Acme", client_id: "larkhall" });
    expect((await post({ item: "deal", action: "hold", note: "waiting" }, "rev")).status).toBe(404);
    expect((await post(RELEASE, "rev")).status).toBe(404);
    // Its own history reads back what it saved; the sample firm's session sees none of it (#510).
    const history = async (token: string) => (await (await GET(get(token))).json()).decisions as { by: string }[];
    expect((await history("acme")).map((d) => d.by)).toEqual(["Ada Acme", "Ada Acme"]);
    expect(await history("rev")).toEqual([]);
    // A bundled case is the sample firm's: no signed text to its client, and no client link for it (#510).
    const text = { item: "deal", action: "approve", text: "Thanks Maya" };
    expect((await post(text, "acme")).status).toBe(404);
    const kase = CASES[0], linkBody = JSON.stringify({ client: kase.client.id, case: kase.id });
    vi.stubEnv("COUNTERSIGN_ORIGIN", "https://cs.test");
    vi.stubEnv("COUNTERSIGN_CLIENT_LINK_SECRET", "s".repeat(32));
    const issue = (token: string) => issueLink(new Request("https://cs.test/api/client-links", { method: "POST", body: linkBody,
      headers: { "content-type": "application/json", cookie: `__Host-cs_session=${token}` } }));
    expect((await issue("acme")).status).toBe(404);
    for (const firmId of ["acme", firm.id]) {
      const token = signClientLink({ firm: firmId, client: kase.client.id, case: kase.id });
      const res = await clientReply(new Request("https://cs.test/api/client-reply", { method: "POST", body: JSON.stringify({ note: "hi" }),
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` } }));
      expect(res.status).toBe(404);
    }
    // Loading the sample firm again shows its own log, never Acme's release or bank details.
    vi.stubEnv("COUNTERSIGN_FIRM", "");
    expect(JSON.stringify(await history("rev"))).not.toContain("Ada Acme");
    expect((await issue("rev")).status).toBe(200);
  });
});
