// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { authStore, memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { firm } from "../../../lib/firm";
import { RUN_MAX_BYTES, type PaymentRunResponse } from "../../../lib/paymentRuns";
import { POST } from "./route";

const RUNS = path.resolve(process.cwd(), "..", "samples", "keane-keith", "clients", "larkhall", "payment-runs");
const run = (f: string) => new Blob([fs.readFileSync(path.join(RUNS, f))]);

async function post(file: Blob, name: string, fields: Record<string, string> = {}, cookie?: string) {
  const form = new FormData();
  form.set("file", new File([file], name));
  for (const [k, v] of Object.entries({ client: "larkhall", date: "2026-12-07", ...fields })) form.set(k, v);
  const multipart = new Request("https://cs.test/", { method: "POST", body: form }); // as a browser sends it, with its length
  const body = await multipart.arrayBuffer();
  const headers = { "content-type": multipart.headers.get("content-type")!, "content-length": String(body.byteLength), ...(cookie && { cookie }) };
  return POST(new Request("https://cs.test/api/payment-runs", { method: "POST", body, headers }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

describe("POST /api/payment-runs (the real engine)", () => {
  it("refuses a type that isn't a text .csv or ASCII .txt with 415", async () => {
    expect((await post(new Blob(["MZ"]), "run.exe")).status).toBe(415);
    expect((await post(new Blob([new Uint8Array([0x50, 0x4b, 3, 4, 0])]), "run.csv")).status).toBe(415);
  });

  it("refuses a file over 5 MB with 413", async () => {
    expect((await post(new Blob([new Uint8Array(RUN_MAX_BYTES + 1).fill(0x61)]), "run.csv")).status).toBe(413);
  });

  it("holds Bluebell in the Larkhall 7 Dec run: 3 pass, 1 hold of £4,324.00", async () => {
    const res = await post(run("2026-12-07.csv"), "2026-12-07.csv");
    expect(res.status).toBe(200);
    const out = (await res.json()) as PaymentRunResponse;
    expect(out.summary).toMatchObject({ pass: 3, hold: 1, check: 0, held_display: "£4,324.00" });
    expect(out.lines.find((l) => l.status === "hold")).toMatchObject({ payee: "Bluebell Coffee Imports", display: "£4,324.00" });
    expect(out.run.file).toBe("2026-12-07.csv");
    expect(out.heldCsv.split("\n")[1]).toMatch(/^2,Bluebell Coffee Imports,/);
  });

  it("passes every line of a clean run", async () => {
    const out = (await (await post(run("2026-12-14-clean.csv"), "2026-12-14-clean.csv", { date: "2026-12-14" })).json()) as PaymentRunResponse;
    expect(out.summary).toMatchObject({ pass: 4, hold: 0, check: 0 });
    expect(out.heldCsv.trim().split("\n")).toHaveLength(1);
  });

  it("reads the same run as a Standard 18 file", async () => {
    const out = (await (await post(run("2026-12-07.std18.txt"), "2026-12-07.std18.txt")).json()) as PaymentRunResponse;
    expect([out.run.format, out.summary.hold, out.summary.held_display]).toEqual(["bacs_std18", 1, "£4,324.00"]);
  });

  it("answers 404 for an unknown client and 400 for a bad date", async () => {
    expect((await post(run("2026-12-07.csv"), "run.csv", { client: "nobody" })).status).toBe(404);
    expect((await post(run("2026-12-07.csv"), "run.csv", { client: "../larkhall" })).status).toBe(404);
    expect((await post(run("2026-12-07.csv"), "run.csv", { date: "tomorrow" })).status).toBe(400);
  });

  it("answers 400 naming the row when the engine can't read the run", async () => {
    const res = await post(new Blob(["payee,amount\nX,lots\n"]), "bad.csv");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^bad\.csv: row 2/);
    expect((await post(new Blob([new Uint8Array([0x70, 0xff, 0x0a])]), "latin.csv")).status).toBe(400);
    for (const csv of ["Bluebell Coffee Imports,12-39-99,99887766,,4324.00,BCI-5549,\n", "payee,amount\nX,12.00,extra\n"]) {
      expect((await post(new Blob([csv]), "odd.csv")).status).toBe(400); // headerless: no lines; extra field
    }
    expect((await post(run("2026-12-07.csv"), "run.csv", { date: "2026-02-30" })).status).toBe(400);
  });

  it("keeps the open demo on the sample pack whatever COUNTERSIGN_PACK says", async () => {
    vi.stubEnv("COUNTERSIGN_PACK", path.join(RUNS, "no-such-private-pack"));
    expect((await post(run("2026-12-07.csv"), "run.csv")).status).toBe(200);
  });

  it("answers 503 with a plain reason when Python is missing", async () => {
    vi.stubEnv("COUNTERSIGN_PYTHON", "no-such-python-countersign");
    const res = await post(run("2026-12-07.csv"), "run.csv");
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/Python is not available/);
  });

  describe("with COUNTERSIGN_AUTH=1", () => {
    beforeEach(() => {
      vi.stubEnv("COUNTERSIGN_AUTH", "1");
      const auth = memoryAuthStore();
      for (const [id, firmId] of [["prep", firm.id], ["other", "firm-b"]]) {
        auth.putUser({ id, firmId, name: id, role: "preparer", createdAt: "" });
        auth.putSession({ tokenHash: sha256(id), userId: id, firmId, expiresAt: "2999-01-01T00:00:00Z" });
      }
      setAuthStore(auth);
    });

    it("needs a session, keeps other firms out, and audits counts only", async () => {
      expect((await post(run("2026-12-07.csv"), "run.csv")).status).toBe(401);
      expect((await post(run("2026-12-07.csv"), "run.csv", {}, "__Host-cs_session=other")).status).toBe(404);
      expect((await post(run("2026-12-07.csv"), "run.csv", {}, "__Host-cs_session=prep")).status).toBe(200);
      const rows = authStore().listAudit(firm.id).filter((r) => r.action === "payment_run_checked");
      expect(rows.map((r) => [r.target, r.detail])).toEqual([["client:larkhall", "4 lines: 3 pass, 1 hold, 0 check"]]);
    });
  });
});
