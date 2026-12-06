// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// The ceremony maths is the library's; these tests cover what we keep: invites, challenges, users.
vi.mock("@simplewebauthn/server", async (orig) => ({
  ...(await orig<typeof import("@simplewebauthn/server")>()),
  verifyRegistrationResponse: vi.fn(async () => ({ verified: true, registrationInfo: { credential: { id: "cred-1", publicKey: new Uint8Array([1, 2]), counter: 0 } } })),
  verifyAuthenticationResponse: vi.fn(async () => ({ verified: true, authenticationInfo: { newCounter: 1 } })),
}));

import { authenticationOptions, registrationOptions, relyingParty, verifyAuthentication, verifyRegistration } from "./passkeys";
import { memoryAuthStore, sha256 } from "./store";

const req = new Request("https://cs.test/api/auth/x");
const now = new Date("2026-12-06T12:00:00Z");
const signed = (challenge: string) => ({
  id: "cred-1", rawId: "cred-1", type: "public-key",
  response: { clientDataJSON: Buffer.from(JSON.stringify({ challenge })).toString("base64url") },
});

function withInvite(expiresAt = "2026-12-07T12:00:00Z") {
  const store = memoryAuthStore();
  store.putInvite({ tokenHash: sha256("tok"), firmId: "acme", role: "owner", createdBy: null, expiresAt, usedAt: null });
  return store;
}

describe("passkey registration from an invite", () => {
  it("creates the invited role in the invite's firm and uses the invite up", async () => {
    const store = withInvite();
    const first = await registrationOptions(store, req, "tok", "Ann", now);
    const second = await registrationOptions(store, req, "tok", "Eve", now);
    expect(first.rp.id).toBe("cs.test");
    expect(first.authenticatorSelection?.userVerification).toBe("required");
    const user = await verifyRegistration(store, req, "tok", signed(first.challenge), now);
    expect(user).toMatchObject({ firmId: "acme", role: "owner", name: "Ann" });
    expect(store.getCredential("cred-1")?.userId).toBe(user.id);
    await expect(verifyRegistration(store, req, "tok", signed(second.challenge), now)).rejects.toMatchObject({ status: 410 });
    await expect(registrationOptions(store, req, "tok", "Eve", now)).rejects.toMatchObject({ status: 410 });
  });

  it("refuses an expired invite and a challenge from another invite", async () => {
    await expect(registrationOptions(withInvite("2026-12-06T11:00:00Z"), req, "tok", "Ann", now)).rejects.toMatchObject({ status: 410 });
    const store = withInvite();
    const o = await registrationOptions(store, req, "tok", "Ann", now);
    await expect(verifyRegistration(store, req, "other", signed(o.challenge), now)).rejects.toMatchObject({ status: 400 });
  });
});

describe("passkey sign-in", () => {
  async function registered() {
    const store = withInvite();
    const o = await registrationOptions(store, req, "tok", "Ann", now);
    return { store, user: await verifyRegistration(store, req, "tok", signed(o.challenge), now) };
  }

  it("signs the user in once per challenge: a replayed response is refused", async () => {
    const { store, user } = await registered();
    const o = await authenticationOptions(store, req, now);
    expect((await verifyAuthentication(store, req, signed(o.challenge), now)).id).toBe(user.id);
    expect(store.getCredential("cred-1")?.counter).toBe(1);
    await expect(verifyAuthentication(store, req, signed(o.challenge), now)).rejects.toMatchObject({ status: 400 });
  });

  it("refuses an expired challenge, a registration challenge and a non-WebAuthn body", async () => {
    const { store } = await registered();
    const o = await authenticationOptions(store, req, now);
    await expect(verifyAuthentication(store, req, signed(o.challenge), new Date("2026-12-06T12:06:00Z"))).rejects.toMatchObject({ status: 400 });
    store.putChallenge({ challenge: "reg", kind: "register", expiresAt: "2026-12-07T00:00:00Z" });
    await expect(verifyAuthentication(store, req, signed("reg"), now)).rejects.toMatchObject({ status: 400 });
    await expect(verifyAuthentication(store, req, { id: "x" }, now)).rejects.toMatchObject({ status: 400 });
  });
});

describe("relying party", () => {
  it("uses the address the browser used, unless COUNTERSIGN_ORIGIN says otherwise", () => {
    const loopback = new Request("http://localhost:3100/api/auth/x", { headers: { host: "127.0.0.1:3100" } });
    expect(relyingParty(loopback)).toEqual({ origin: "http://127.0.0.1:3100", rpID: "127.0.0.1" });
    const proxied = new Request("http://10.0.0.5/x", { headers: { "x-forwarded-proto": "https", "x-forwarded-host": "cs.example" } });
    expect(relyingParty(proxied).origin).toBe("https://cs.example");
    vi.stubEnv("COUNTERSIGN_ORIGIN", "https://app.test/");
    expect(relyingParty(loopback)).toEqual({ origin: "https://app.test", rpID: "app.test" });
    vi.unstubAllEnvs();
  });
});
