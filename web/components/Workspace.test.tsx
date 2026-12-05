import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CASES } from "../lib/cases";
import { record } from "../lib/notifications";
import Workspace from "./Workspace";

const path = vi.hoisted(() => ({ now: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));
afterEach(() => { cleanup(); sessionStorage.clear(); });

it("labels every link in words, with a count only where held money needs the reviewer", () => {
  path.now = "/";
  render(<Workspace>page</Workspace>);
  const nav = screen.getByRole("complementary");
  expect(nav.textContent).not.toMatch(/\b[A-Z]\d\b/);
  const held = CASES.filter((c) => c.status === "on-hold").length;
  expect(screen.getAllByRole("link", { name: /Review queue/ })[0].textContent).toBe(`Review queue, needs you: ${held}`);
  expect(screen.queryByText("Case file")).toBeNull();
});

it("on a case lists its sections, and the holds count clears once each alert is decided", () => {
  const c = CASES.find((x) => x.alerts.length)!;
  path.now = `/cases/${c.id}`;
  render(<Workspace>page</Workspace>);
  const holds = screen.getAllByRole("link", { name: /Bank holds/ })[0];
  expect(holds.textContent).toBe(`Bank holds, needs you: ${c.alerts.length}`);
  act(() => c.alerts.forEach((a) => record({ kind: "decision", item: `alert:${a.id}`, action: "hold", saved: "Saved", at: new Date().toISOString() })));
  expect(holds.textContent).toBe("Bank holds");
});
