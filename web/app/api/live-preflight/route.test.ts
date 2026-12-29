import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryAuthStore, setAuthStore, sha256 } from "../../../lib/auth/store";
import type { Role } from "../../../lib/auth/types";
import { firm } from "../../../lib/firm";
import { PREFLIGHT_ROUTE } from "../../../lib/liveMode";
import { GET } from "./route";

const signIn = (role: Role) => {
  const store = memoryAuthStore();
  store.putUser({ id: role, firmId: firm.id, name: role, role, createdAt: "" });
  store.putSession({ tokenHash: sha256(role), userId: role, firmId: firm.id, expiresAt: "2999-01-01T00:00:00Z" });
  setAuthStore(store);
  vi.stubEnv("COUNTERSIGN_AUTH", "1");
};
const get = async (token?: string) => {
  const res = await GET(new Request(`https://cs.test${PREFLIGHT_ROUTE}`, token ? { headers: { cookie: `__Host-cs_session=${token}` } } : {}));
  return { status: res.status, cache: res.headers.get("cache-control"), body: await res.json() };
};

describe("GET /api/live-preflight", () => {
  afterEach(() => {
    setAuthStore(undefined);
    vi.unstubAllEnvs();
  });

  it("answers 401 with auth off: there is no reviewer", async () => {
    vi.stubEnv("COUNTERSIGN_AUTH", "");
    const { status, cache, body } = await get();
    expect(status).toBe(401);
    expect(cache).toBe("no-store");
    expect(body).not.toHaveProperty("checks");
  });

  it("answers 401 signed out and 403 for a preparer", async () => {
    signIn("preparer");
    const out = await get();
    expect([out.status, out.cache]).toEqual([401, "no-store"]);
    const prep = await get("preparer");
    expect([prep.status, prep.cache]).toEqual([403, "no-store"]);
    expect(prep.body).not.toHaveProperty("checks");
  });

  it.each(["owner", "reviewer"] as const)("answers a %s with the report, not ok while checks are missing", async (role) => {
    signIn(role);
    const { status, cache, body } = await get(role);
    expect(status).toBe(200);
    expect(cache).toBe("no-store");
    expect(body).toEqual({ ok: false, checks: [] });
  });
});
