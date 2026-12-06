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

it("phone menu locks scroll, traps focus and closes on Escape", () => {
  render(<Navbar links={links} />);
  const toggle = screen.getByRole("button", { name: "Open menu" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.body.style.overflow).toBe("hidden");
  expect(document.getElementById("lp-nav-sheet")).toBeTruthy();

  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.getElementById("lp-nav-sheet")).toBeNull();
  expect(document.body.style.overflow).toBe("");
  expect(document.activeElement).toBe(toggle);
});
