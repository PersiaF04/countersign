import { afterEach, describe, expect, it, vi } from "vitest";
import { surelyUnsaved } from "./clientLinkUse";
import { record } from "./decisionLog";

const refused = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error(`connect ${code}`), { code }) });

describe("a KV log write that never left the server gives the single-use link back (#552)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function kvError(fail: () => never | Promise<never>) {
    vi.stubEnv("KV_REST_API_URL", "https://kv.test");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    vi.stubGlobal("fetch", vi.fn(fail));
    const r = await record({ case_id: "c", answer: "yes", persisted: false, via: null, id: null } as never);
    expect(r.store).toBe("kv");
    return r.error!;
  }

  it("keeps the cause's code, and a refused or unresolved KV surely saved nothing", async () => {
    for (const code of ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]) {
      const error = await kvError(() => { throw refused(code); });
      expect(error).toBe(`log store not reachable: fetch failed (${code})`);
      expect(surelyUnsaved("kv", error)).toBe(true);
    }
  });

  it("reads the first code of a multi-address connect failure", async () => {
    const cause = new AggregateError([Object.assign(new Error("a"), { code: "ECONNREFUSED" })]);
    const error = await kvError(() => { throw new TypeError("fetch failed", { cause }); });
    expect(surelyUnsaved("kv", error)).toBe(true);
  });

  it("keeps the link spent after a timeout or a dropped connection, which may have saved the reply", async () => {
    const timeout = await kvError(() => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); });
    expect(surelyUnsaved("kv", timeout)).toBe(false);
    expect(surelyUnsaved("kv", await kvError(() => { throw refused("ECONNRESET"); }))).toBe(false);
    expect(surelyUnsaved("kv", "log store not reachable: KV 503")).toBe(true);
  });
});
