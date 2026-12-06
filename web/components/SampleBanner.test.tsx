import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FIRM, SAMPLE_DATA_LABEL } from "../lib/firm";
import Workspace from "./Workspace";

const path = vi.hoisted(() => ({ now: "/desk" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));
afterEach(() => cleanup());

it("renders a persistent Sample data banner with an Exit sample link across workspace routes", () => {
  for (const route of ["/desk", "/cases/hughes-cis-check", "/clients", "/channels"]) {
    path.now = route;
    render(<Workspace>content</Workspace>);
    const banner = screen.getByRole("region", { name: SAMPLE_DATA_LABEL });
    expect(banner.textContent).toContain(SAMPLE_DATA_LABEL);
    expect(banner.textContent).toContain(FIRM);
    expect(within(banner).getByRole("link", { name: "Exit sample" }).getAttribute("href")).toBe("/");
    cleanup();
  }
});
