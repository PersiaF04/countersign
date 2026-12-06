// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import { CASES } from "../../../lib/cases";
import { firm } from "../../../lib/firm";
import { GET, POST } from "./route";

let store: ReturnType<typeof memoryAuthStore>;
const call = async (who: string | undefined, body?: object) => {
  const init = { headers: { "content-type": "application/json", ...(who && { cookie: `__Host-cs_session=${who}` }) } };
  const res = body
    ? await POST(new Request("https://cs.test/api/onboarding", { ...init, method: "POST", body: JSON.stringify(body) }))
    : await GET(new Request("https://cs.test/api/onboarding", init));
  return { status: res.status, out: await res.json() };
};
const actions = (firmId = firm.id) => store.listAudit(firmId).map((r) => `${r.action} ${r.target}`).reverse();

beforeEach(() => {
  store = memoryAuthStore();
  for (const [id, firmId] of [["rev", firm.id], ["rev2", firm.id], ["other", "firm-b"]]) {
    store.putUser({ id, firmId, name: id, role: "reviewer", createdAt: "" });
    store.putSession({ tokenHash: sha256(id), userId: id, firmId, expiresAt: "2999-01-01T00:00:00Z" });
  }
  setAuthStore(store);
  vi.stubEnv("COUNTERSIGN_AUTH", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

describe("/api/onboarding (#458)", () => {
  it("records each step and activated once per firm, case_open on every open, and GET survives a new browser", async () => {
    const id = CASES[0].id;
    await call("rev", { step: "reviewer" });
    await call("rev2", { step: "reviewer" });
    await call("rev", { step: "case", case: id });
    const { out } = await call("rev2", { step: "case", case: id });
    expect(actions()).toEqual(["onboarding_step_completed reviewer", `case_open case:${id}`, "onboarding_step_completed case",
      `activated ${firm.id}`, `case_open case:${id}`]);
    expect(out).toMatchObject({ recorded: true, steps: [{ id: "reviewer" }, { id: "case" }] });
    expect(out.activated).toEqual(expect.any(String));
    expect((await call("rev2")).out).toEqual(out);
    expect((await call("other")).out).toEqual({ recorded: true, steps: [], activated: null });
  });

  it("refuses an unknown step, another firm's or an unknown case, and a caller without a session", async () => {
    expect((await call("rev", { step: "launch" })).status).toBe(400);
    expect((await call("rev", { step: "case", case: "nope" })).status).toBe(404);
    expect((await call("other", { step: "case", case: CASES[0].id })).status).toBe(404);
    expect((await call(undefined, { step: "case" })).status).toBe(401);
    expect([...actions(), ...actions("firm-b")]).toEqual([]);
  });

  it("keeps nothing with sign-in off", async () => {
    vi.stubEnv("COUNTERSIGN_AUTH", "");
    expect(await call(undefined, { step: "case", case: CASES[0].id })).toEqual({ status: 200, out: { recorded: false, steps: [], activated: null } });
    expect((await call(undefined)).out.recorded).toBe(false);
    expect(actions()).toEqual([]);
  });
});
