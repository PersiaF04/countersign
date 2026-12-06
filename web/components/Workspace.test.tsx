import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Workspace from "./Workspace";

const path = vi.hoisted(() => ({ now: "/desk" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));
afterEach(() => { cleanup(); sessionStorage.clear(); });

it("sidebar is Queue, Clients and Channels — no section codes, per-case nav or tech internals", () => {
  path.now = "/desk";
  render(<Workspace>page</Workspace>);
  const nav = screen.getByRole("complementary");
  expect(nav.textContent).not.toMatch(/\b[A-Z]\d\b/);
  expect(nav.textContent).not.toMatch(/n8n/i);
  for (const label of ["Queue", "Clients", "Channels"]) {
    expect(screen.getAllByRole("link", { name: label }).length).toBeGreaterThan(0);
  }
  expect(screen.queryByText("Case file")).toBeNull();
});

it("marks Queue active on /desk and /cases/*, Clients on /clients, and only home on /", () => {
  for (const [now, expected] of [
    ["/desk", "Queue"],
    ["/cases/hughes-cis-check", "Queue"],
    ["/clients", "Clients"],
    ["/channels", "Channels"],
    ["/", "Countersign home"],
  ] as const) {
    path.now = now;
    render(<Workspace>page</Workspace>);
    const active = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(active.map((l) => l.textContent)).toEqual(expected ? [expected] : []);
    cleanup();
  }
});

it("logo and the Countersign home item both link to the landing page from every app page", () => {
  for (const now of ["/desk", "/cases/hughes-cis-check", "/clients", "/channels"]) {
    path.now = now;
    render(<Workspace>page</Workspace>);
    const logos = screen.getAllByRole("link", { name: /^Countersign\s*review desk$/ });
    expect(logos.length).toBe(2);
    for (const l of logos) expect(l.getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Countersign home" }).getAttribute("href")).toBe("/");
    cleanup();
  }
});

it("mobile menu toggles open and closes on Escape returning focus to the button", () => {
  path.now = "/desk";
  render(<Workspace>page</Workspace>);
  const btn = screen.getByRole("button", { name: "Menu" });
  fireEvent.click(btn);
  expect(btn.getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById("ws-menu")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(btn.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(btn);
});
