import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TeamSettings from "./TeamSettings";

const routes = (map: Record<string, [number, unknown]>) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(map[url][1]), { status: map[url][0] })));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the not-enabled state when the deploy is open", async () => {
  routes({ "/api/auth/session": [200, { authEnabled: false }] });
  render(<TeamSettings />);
  expect(await screen.findByRole("heading", { name: "Sign-in is not enabled on this deployment" })).toBeTruthy();
});

it("lists members and gives an owner a copyable invite link", async () => {
  routes({
    "/api/auth/session": [200, { authEnabled: true, firmId: "f", user: { id: "u1", name: "Fiona Keane", role: "owner" } }],
    "/api/auth/team": [200, { members: [{ id: "u1", name: "Fiona Keane", role: "owner", createdAt: "2026-12-06T10:00:00Z" }] }],
    "/api/auth/invites": [200, { link: "https://x.test/invite?token=abc", role: "reviewer", expiresAt: "2026-12-07T10:00:00Z" }],
  });
  render(<TeamSettings />);
  const team = await screen.findByRole("region", { name: "Members" });
  expect(within(team).getByText("Fiona Keane")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Create invite link" }));
  expect(((await screen.findByLabelText(/works once/)) as HTMLInputElement).value).toBe("https://x.test/invite?token=abc");
});

it("points a signed-out visitor to sign-in", async () => {
  routes({ "/api/auth/session": [401, { error: "not signed in" }] });
  render(<TeamSettings />);
  expect((await screen.findByRole("link", { name: "Sign in with your passkey" })).getAttribute("href")).toBe("/sign-in");
});
