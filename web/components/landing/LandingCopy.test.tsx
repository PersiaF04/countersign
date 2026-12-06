import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import ProductPage from "../../app/page";
import { SAMPLE_DATA_LABEL, SAMPLE_FIRM_HREF } from "../../lib/firm";

afterEach(() => cleanup());

const PACK_NAMES = /(keane|keith|fiona|larkhall|bluebell|steamline|brixmoor|thameside|maya|carter|hughes)/i;

it("landing page uses neutral product copy with no hard-coded sample-firm or pack names", () => {
  const { container } = render(<ProductPage />);
  const credit = container.querySelector("[data-credit]");
  expect(credit?.textContent).toMatch(/synthetic data, Alfrd, CC BY 4\.0/);
  credit!.remove();
  expect(container.textContent).not.toMatch(PACK_NAMES);
  for (const el of container.querySelectorAll("[title]")) {
    expect(el.getAttribute("title")).not.toMatch(PACK_NAMES);
  }
});

it("landing page links to the sample firm and labels the replay as sample data", () => {
  render(<ProductPage />);
  const ctas = screen.getAllByRole("link", { name: "Try the sample firm" });
  for (const cta of ctas) expect(cta.getAttribute("href")).toBe(SAMPLE_FIRM_HREF);
  expect(screen.getByText(SAMPLE_DATA_LABEL)).toBeTruthy();
});
