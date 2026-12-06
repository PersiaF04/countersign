import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SAMPLE_FIRM_HREF } from "../../lib/firm";
import Footer from "./Footer";

afterEach(() => cleanup());

it("links the sections, the sample firm and back to top, and credits the data", () => {
  render(<Footer links={[{ id: "flow", label: "How it works" }]} />);
  expect(screen.getByRole("link", { name: "How it works" }).getAttribute("href")).toBe("#flow");
  expect(screen.getByRole("link", { name: "Open the review desk" }).getAttribute("href")).toBe(SAMPLE_FIRM_HREF);
  expect(screen.getByRole("link", { name: "Security & data" }).getAttribute("href")).toBe("/security");
  expect(screen.getByRole("link", { name: /Back to top/ }).getAttribute("href")).toBe("#top");
  expect(screen.getByRole("contentinfo").textContent).toMatch(/Keane & Keith synthetic data, Alfrd, CC BY 4\.0/);
});
