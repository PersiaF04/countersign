import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CASES } from "../lib/cases";
import ClientLinkResolve, { ClientEntry } from "./ClientLinkResolve";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ""; });

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

it("opens the case a signed link claims, whatever client id the URL carried", async () => {
  window.location.hash = `#case=${CASES[0].id}&link=signed-token`;
  const fetchMock = vi.fn().mockReturnValue(json(200, { case: CASES[0] }));
  vi.stubGlobal("fetch", fetchMock);
  render(<ClientLinkResolve />);
  expect(await screen.findByText(/^Yes, (you can take this deal|only if these conditions)/)).toBeTruthy();
  expect(fetchMock.mock.calls[0][0]).toBe("/api/client-reply");
  expect((fetchMock.mock.calls[0][1]!.headers as Record<string, string>).authorization).toBe("Bearer signed-token");
});

it("a signed link narrows a bundled client to the claimed case, so the reply binds to it", async () => {
  const [A, B] = CASES;
  window.location.hash = `#case=${B.id}&link=signed-token`;
  const fetchMock = vi.fn().mockReturnValue(json(200, { case: B }));
  vi.stubGlobal("fetch", fetchMock);
  render(<ClientEntry cases={CASES} />);
  // The claimed case's content renders; the other case's question (which used to take the reply) never does.
  if (B.question) expect(await screen.findByText(B.question.text)).toBeTruthy();
  expect(screen.queryByText(A.ask.text)).toBeNull();
  if (A.question) expect(screen.queryByText(A.question.text)).toBeNull();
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
