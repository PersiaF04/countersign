import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadFirm } from "../lib/firm";

// A new firm: its own id (so no sample cases match) and no channels, read through the real loaders.
vi.mock("../../samples/keane-keith/firm.json", () => ({ default: { schemaVersion: 1, id: "new-firm", name: "New Firm", email: {} } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => {} }) }));
afterEach(cleanup);

const links = () => [...document.querySelectorAll("main a")].map((a) => [a.textContent, a.getAttribute("href")]);

it("loads no cases for a firm the manifest doesn't know", async () => {
  expect(loadFirm().id).toBe("new-firm");
  expect((await import("../lib/cases")).CASES).toEqual([]);
});

it("clients: says what goes there and gives one action", async () => {
  const { default: Page } = await import("../app/clients/page");
  render(<Page />);
  expect(screen.getByRole("heading", { name: "No clients yet" })).toBeTruthy();
  expect(links()).toEqual([["Add a client", "/settings#onboarding"]]);
});

it("channels: no phone mock or deal figures, one action", async () => {
  const { default: Page } = await import("../app/channels/page");
  render(<Page />);
  expect(screen.getByRole("heading", { name: "No channels connected" })).toBeTruthy();
  expect(links()).toEqual([["Connect a channel", "/settings#firm-channels"]]);
  expect(document.querySelector("main")!.textContent).not.toMatch(/£/);
});
