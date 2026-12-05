import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

import { CountUp, Reveal, Stagger, StaggerItem } from "./motion";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("Reveal marks itself shown and keeps its tag and props", () => {
  render(<Reveal as="section" id="sec-B1" delay={100}>hi</Reveal>);
  const el = document.getElementById("sec-B1")!;
  expect(el.tagName).toBe("SECTION");
  expect(el.className).toContain("m-reveal");
  expect(el.dataset.shown).toBe("true");
  expect(el.style.getPropertyValue("--reveal-delay")).toBe("100ms");
});

it("StaggerItem carries its index as --stagger-index", () => {
  render(<Stagger><StaggerItem index={2}>b</StaggerItem></Stagger>);
  expect(screen.getByText("b").style.getPropertyValue("--stagger-index")).toBe("2");
});

it("CountUp shows the final figure at once under reduced motion", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} }));
  await act(async () => { render(<CountUp pence={2077962} />); });
  expect(screen.getAllByText("£20,779.62")).toHaveLength(2);
});
