// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@simplewebauthn/server", async (orig) => ({
  ...(await orig<typeof import("@simplewebauthn/server")>()),
  verifyRegistrationResponse: vi.fn(async () => ({ verified: true, registrationInfo: { credential: { id: "cred-1", publicKey: new Uint8Array([1]), counter: 0 } } })),
  verifyAuthenticationResponse: vi.fn(async () => ({ verified: true, authenticationInfo: { newCounter: 1 } })),
}));

import { memoryAuthStore, setAuthStore, sha256, type AuthStore } from "../../../lib/auth/store";
import { POST as loginOptions } from "./login/options/route";
import { POST as loginVerify } from "./login/verify/route";
import { POST as logout } from "./logout/route";
import { POST as registerOptions } from "./register/options/route";
import { POST as registerVerify } from "./register/verify/route";
import { GET as session } from "./session/route";

const post = (body: unknown, cookie = "") => new Request("https://cs.test/api/auth", { method: "POST", headers: { cookie, origin: "https://cs.test", "content-type": "application/json" }, body: JSON.stringify(body) });
const signed = (challenge: string) => ({ id: "cred-1", response: { clientDataJSON: Buffer.from(JSON.stringify({ challenge })).toString("base64url") } });
const sessionOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];
let store: AuthStore;

beforeEach(() => {
  store = memoryAuthStore();
  store.putInvite({ tokenHash: sha256("tok"), firmId: "acme", role: "reviewer", createdBy: null, expiresAt: "2999-01-01T00:00:00Z", usedAt: null });
  setAuthStore(store);
});
afterEach(() => {
  vi.unstubAllEnvs();
  setAuthStore(undefined);
});

it("with COUNTERSIGN_AUTH off, says so and serves no ceremony", async () => {
  expect(await (await session(new Request("https://cs.test/api/auth/session"))).json()).toEqual({ authEnabled: false });
  expect((await registerOptions(post({ token: "tok", name: "Ann" }))).status).toBe(404);
});

describe("/api/auth with COUNTERSIGN_AUTH=1", () => {
  beforeEach(() => vi.stubEnv("COUNTERSIGN_AUTH", "1"));

  it("accepts an invite, sets a hardened session cookie, signs out", async () => {
    const { options } = await (await registerOptions(post({ token: "tok", name: "Ann" }))).json();
    const res = await registerVerify(post({ token: "tok", response: signed(options.challenge) }));
    expect(await res.json()).toMatchObject({ authEnabled: true, firmId: "acme", user: { name: "Ann", role: "reviewer" } });
    expect(res.headers.get("set-cookie")).toMatch(/^__Host-cs_session=[\w-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=43200$/);
    const me = new Request("https://cs.test/api/auth/session", { headers: { cookie: sessionOf(res) } });
    expect((await (await session(me)).json()).user.name).toBe("Ann");
    expect(store.listAudit("acme").map((r) => r.action)).toEqual(["sign_in"]);
    await logout(post({}, sessionOf(res)));
    expect((await session(me)).status).toBe(401);
  });

  it("signs in with a passkey and refuses the same response again", async () => {
    const { options: r } = await (await registerOptions(post({ token: "tok", name: "Ann" }))).json();
    await registerVerify(post({ token: "tok", response: signed(r.challenge) }));
    const { options } = await (await loginOptions(post({}))).json();
    expect((await loginVerify(post({ response: signed(options.challenge) }))).status).toBe(200);
    const replay = await loginVerify(post({ response: signed(options.challenge) }));
    expect(replay.status).toBe(400);
    expect(replay.headers.get("set-cookie")).toBeNull();
  });

  it("answers 401 without a session and 400 without a token", async () => {
    expect((await session(new Request("https://cs.test/api/auth/session"))).status).toBe(401);
    expect((await registerOptions(post({ name: "Ann" }))).status).toBe(400);
  });

  it("refuses a cross-site POST, so nobody can sign a visitor in or out", async () => {
    const xsite = (body: unknown) => new Request("https://cs.test/api/auth", { method: "POST", headers: { origin: "https://evil.test" }, body: JSON.stringify(body) });
    expect((await loginVerify(xsite({ response: signed("x") }))).status).toBe(403);
    expect((await logout(xsite({}))).status).toBe(403);
  });
});
