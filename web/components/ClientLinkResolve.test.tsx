import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CASES } from "../lib/cases";
import ClientLinkResolve, { ClientEntry, type ReplySurface } from "./ClientLinkResolve";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ""; });

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const surface = (c = CASES[0]): ReplySurface => ({
  firm: { name: "Keane & Keith" },
  client: { id: c.client.id, name: c.client.name, contact: c.client.contact },
  case: { id: c.id, title: c.title, question: c.question ?? null, due: c.due ?? null },
  expires: new Date(Date.now() + 3.6e6).toISOString(),
});

it("opens the question a signed link claims, whatever client id the URL carried", async () => {
  window.location.hash = `#case=${CASES[0].id}&link=signed-token`;
  const fetchMock = vi.fn().mockReturnValue(json(200, surface()));
  vi.stubGlobal("fetch", fetchMock);
  render(<ClientLinkResolve />);
  expect(await screen.findByText("One question for you")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Send to / })).toBeTruthy();
  expect(fetchMock.mock.calls[0][0]).toBe("/api/client-reply");
  expect((fetchMock.mock.calls[0][1]!.headers as Record<string, string>).authorization).toBe("Bearer signed-token");
  // The reply surface never carries figures — none may appear on the page.
  expect(screen.queryByText(/£\d/)).toBeNull();
});

it("a signed link narrows a bundled client to the claimed case, so the reply binds to it", async () => {
  const [A, B] = CASES;
  window.location.hash = `#case=${B.id}&link=signed-token`;
  const fetchMock = vi.fn().mockReturnValue(json(200, surface(B)));
  vi.stubGlobal("fetch", fetchMock);
  render(<ClientEntry cases={CASES} />);
  expect(await screen.findByText("One question for you")).toBeTruthy();
  // The other case's ask/question never renders.
  expect(screen.queryByText(A.title)).toBeNull();
  if (A.ask?.text) expect(screen.queryByText(A.ask.text)).toBeNull();
});

it("says so when the link is missing, expired or refused — and offers the phone fallback", async () => {
  render(<ClientLinkResolve />);
  expect(await screen.findByText("This link didn't open")).toBeTruthy();
  window.location.hash = "#case=x&link=old-token";
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(json(401, { error: "link has expired" })));
  render(<ClientLinkResolve />);
  expect(await screen.findByText(/expired.*Ask the firm to send a fresh one/i)).toBeTruthy();
  expect(screen.getAllByRole("link", { name: /^Call / }).length).toBeGreaterThan(0);
});
