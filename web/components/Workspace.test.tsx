import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Workspace from "./Workspace";

const path = vi.hoisted(() => ({ now: "/desk" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));
afterEach(() => { cleanup(); sessionStorage.clear(); });

it("sidebar is Queue, Clients and Channels — no section codes or per-case nav", () => {
  path.now = "/desk";
  render(<Workspace>page</Workspace>);
  const nav = screen.getByRole("complementary");
  expect(nav.textContent).not.toMatch(/\b[A-Z]\d\b/);
  for (const label of ["Queue", "Clients", "Channels"]) {
    expect(screen.getAllByRole("link", { name: label }).length).toBeGreaterThan(0);
  }
  expect(screen.queryByText("Case file")).toBeNull();
});

it("marks the current section with aria-current", () => {
  path.now = "/clients";
  render(<Workspace>page</Workspace>);
  const links = screen.getAllByRole("link", { name: "Clients" });
  expect(links.some((l) => l.getAttribute("aria-current") === "page")).toBe(true);
});
