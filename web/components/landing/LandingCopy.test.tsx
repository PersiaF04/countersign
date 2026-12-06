import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import ProductPage from "../../app/page";
import { SAMPLE_DATA_LABEL, SAMPLE_FIRM_HREF } from "../../lib/firm";

afterEach(() => cleanup());

const PACK_NAMES = /\b(keane|keith|fiona|larkhall|bluebell|steamline|brixmoor|thameside|maya|carter|hughes)\b/i;

it("landing page uses neutral product copy with no hard-coded sample-firm or pack names", () => {
  const { container } = render(<ProductPage />);
  expect(container.textContent).not.toMatch(PACK_NAMES);
  for (const el of container.querySelectorAll("[title]")) {
    expect(el.getAttribute("title")).not.toMatch(PACK_NAMES);
  }
});

it("landing page links to the sample firm and labels the replay as sample data", () => {
  render(<ProductPage />);
  const cta = screen.getByRole("link", { name: "Try the sample firm" });
  expect(cta.getAttribute("href")).toBe(SAMPLE_FIRM_HREF);
  expect(screen.getByText(SAMPLE_DATA_LABEL)).toBeTruthy();
});
