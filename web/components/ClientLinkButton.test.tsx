import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ClientLinkButton from "./ClientLinkButton";

const writeText = vi.fn(async () => {});
Object.assign(navigator, { clipboard: { writeText } });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); writeText.mockClear(); });

it("posts the case's client and copies the signed link with its expiry", async () => {
  const post = vi.fn(async (_u: string, _i?: RequestInit) => new Response(JSON.stringify({ url: "https://cs.example/client/larkhall#case=a&link=t", expires: "2026-12-13T10:00:00Z" }), { status: 200 }));
  vi.stubGlobal("fetch", post);
  render(<ClientLinkButton client="larkhall" kase="larkhall-vat" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy client link" }));
  await waitFor(() => expect(screen.getByRole("button").textContent).toContain("Link copied"));
  expect(JSON.parse((post.mock.calls[0][1] as RequestInit).body as string)).toEqual({ client: "larkhall", case: "larkhall-vat" });
  expect(writeText).toHaveBeenCalledWith("https://cs.example/client/larkhall#case=a&link=t");
  expect(screen.getByText(/works until 13 Dec/)).toBeTruthy();
});

it("disappears when the route says links need sign-in on", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "client links need sign-in on" }), { status: 404 })));
  render(<ClientLinkButton client="larkhall" kase="larkhall-vat" />);
  fireEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
});

it("shows the route's reason when the link cannot be made", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "COUNTERSIGN_ORIGIN is not set, so a client link has no public address" }), { status: 503 })));
  render(<ClientLinkButton client="larkhall" kase="larkhall-vat" />);
  fireEvent.click(screen.getByRole("button"));
  expect((await screen.findByRole("alert")).textContent).toContain("COUNTERSIGN_ORIGIN is not set");
});
