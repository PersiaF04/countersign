import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Button from "./Button";
afterEach(cleanup);

it("a reason disables the button, stays focusable and is announced", () => {
  const click = vi.fn(); render(<Button reason="Saving your decision" onClick={click}>Approve</Button>);
  const b = screen.getByRole("button", { name: "Approve", description: "Saving your decision" });
  expect(b.getAttribute("aria-disabled")).toBe("true");
  expect(b.hasAttribute("disabled")).toBe(false);
  fireEvent.click(b);
  expect(click).not.toHaveBeenCalled();
});

it("busy keeps the label, marks aria-busy and ignores clicks", () => {
  const click = vi.fn(); render(<Button kind="primary" busy onClick={click}>Sign and send</Button>);
  const b = screen.getByRole("button", { name: "Sign and send" });
  expect(b.getAttribute("aria-busy")).toBe("true");
  fireEvent.click(b);
  expect(click).not.toHaveBeenCalled();
});
