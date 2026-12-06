import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { firm } from "../lib/firm";
import EmailConnection from "./EmailConnection";

afterEach(() => cleanup());

it("shows both sides as not connected for the sample firm, with no buttons", () => {
  render(<EmailConnection email={firm.email} />);
  expect(screen.getAllByText("Not connected")).toHaveLength(2);
  expect(screen.queryByRole("button")).toBeNull();
});

it("copies a connected inbound address", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  render(<EmailConnection email={{ inbound: { address: "in@firm.test", status: "connected" }, sending: null }} />);
  expect(screen.getByText("Connected")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Copy address" }));
  expect(writeText).toHaveBeenCalledWith("in@firm.test");
  await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy());
});

it("shows why a failing mailbox is failing", () => {
  render(<EmailConnection email={{ inbound: null, sending: { address: "fiona@firm.test", status: "failing", checkedAt: "2026-12-06T09:00:00Z", error: "token expired" } }} />);
  expect(screen.getByText("Failing")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("Failing since 6 Dec 2026, 09:00: token expired");
});
