import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AcceptInvite, SignIn } from "./AuthScreens";

const browser = vi.hoisted(() => ({ supports: true, error: null as Error | null }));
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => browser.supports,
  startAuthentication: async () => { if (browser.error) throw browser.error; return {}; },
  startRegistration: async () => ({}),
}));
const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); browser.supports = true; browser.error = null; });

it("announces a closed passkey prompt on sign-in", async () => {
  answer(200, { options: {} });
  browser.error = Object.assign(new Error("denied"), { name: "NotAllowedError" });
  render(<SignIn />);
  fireEvent.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/closed or timed out/);
});

it("says when the browser has no passkey support", () => {
  browser.supports = false;
  render(<SignIn />);
  expect(screen.getByRole("alert").textContent).toMatch(/can't use passkeys/);
  expect(screen.getByRole("button", { name: "Sign in with a passkey" }).getAttribute("aria-disabled")).toBe("true");
});

it("asks for a name, then shows the used-or-expired state on 410", async () => {
  answer(410, { error: "invite used or expired" });
  render(<AcceptInvite token="t" firmName="Keane & Keith" />);
  fireEvent.click(screen.getByRole("button", { name: "Create passkey and join" }));
  expect(screen.getByRole("alert").textContent).toMatch(/Enter your name/);
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Sam Reid" } });
  fireEvent.click(screen.getByRole("button", { name: "Create passkey and join" }));
  const heading = await screen.findByRole("heading", { name: "This invite link was used or has expired" });
  expect(heading.closest("[role=alert]")?.textContent).toMatch(/Ask the owner at Keane & Keith/);
});
