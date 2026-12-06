import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Navbar from "./Navbar";

afterEach(() => cleanup());

const links = [{ id: "flow", label: "How it works" }, { id: "catches", label: "What it catches" }];

it("links the wordmark home and each shortcut to its section", () => {
  render(<Navbar links={links} />);
  expect(screen.getByRole("link", { name: "Countersign" }).getAttribute("href")).toBe("/");
  expect(screen.getAllByRole("link", { name: "How it works" })[0].getAttribute("href")).toBe("#flow");
});

it("phone menu hides the page behind it, locks scroll and closes on Escape", () => {
  render(<><Navbar links={links} /><main>page</main></>);
  const toggle = screen.getByRole("button", { name: "Open menu" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.body.style.overflow).toBe("hidden");
  expect(document.getElementById("lp-nav-sheet")).toBeTruthy();
  expect(document.querySelector("main")!.inert).toBe(true);

  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.getElementById("lp-nav-sheet")).toBeNull();
  expect(document.body.style.overflow).toBe("");
  expect(document.activeElement).toBe(toggle);
  expect(document.querySelector("main")!.inert).toBe(false);
});

it("tapping the wordmark closes the phone menu", () => {
  render(<Navbar links={links} />);
  fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
  fireEvent.click(screen.getByRole("link", { name: "Countersign" }));
  expect(document.getElementById("lp-nav-sheet")).toBeNull();
  expect(document.body.style.overflow).toBe("");
});

it("lights the tapped shortcut straight away, before the smooth scroll lands", () => {
  render(<Navbar links={links} />);
  const catches = screen.getAllByRole("link", { name: "What it catches" })[0];
  fireEvent.click(catches);
  expect(catches.getAttribute("aria-current")).toBe("location");
});
