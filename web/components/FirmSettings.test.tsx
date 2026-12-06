import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { firm, loadFirm } from "../lib/firm";
import FirmSettings from "./FirmSettings";

afterEach(() => cleanup());

it("shows the sample firm's reviewers, sign-off line and channels from firm.json ", () => {
  render(<FirmSettings firm={firm} />);
  const reviewers = screen.getByRole("region", { name: "Reviewers" });
  expect(within(reviewers).getByText("Fiona Keane")).toBeTruthy();
  expect(within(reviewers).getByText("Preparer")).toBeTruthy();
  expect(screen.getByText("— Thanks, Fiona")).toBeTruthy();
  const channels = screen.getByRole("region", { name: "Channels" });
  expect(within(channels).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["WhatsApp", "Telegram", "Email"]);
  expect(screen.queryByRole("button")).toBeNull();
});

it("shows designed empty states for a new firm", () => {
  render(<FirmSettings firm={loadFirm({ schemaVersion: 1, id: "new", name: "New Practice" })} />);
  expect(screen.getByText(/No reviewers yet/)).toBeTruthy();
  expect(screen.getByText(/No sign-off line yet/)).toBeTruthy();
  expect(screen.getByText(/No channels yet/)).toBeTruthy();
});
