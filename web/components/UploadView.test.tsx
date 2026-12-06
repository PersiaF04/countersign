import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { clientFiles } from "../lib/upload";
import UploadView from "./UploadView";

afterEach(() => cleanup());

const larkhall = clientFiles(
  { schemaVersion: 1, id: "larkhall", name: "Larkhall", evidence: [{ kind: "transaction", path: "pack/clients/larkhall/bank/2026-11.csv", parser: "bank_csv" }] },
  { needs_person: [{ file: "x/a.jpg", reason: "photo (JPEG): no receipt reader yet" }] },
);

it("shows what each client's case is built from, what couldn't be read, and no upload controls", () => {
  render(<UploadView clients={[larkhall]} />);
  expect(screen.getByText("Built from 1 file")).toBeTruthy();
  expect(screen.getByRole("link", { name: "2026-11.csv" }).getAttribute("href")).toMatch(/samples\/keane-keith\/pack\/clients\/larkhall\/bank\/2026-11\.csv$/);
  expect(screen.getByText("Couldn't read (1)")).toBeTruthy();
  expect(screen.getByText(/1 bank CSV file uses the standard reader/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.querySelector("input")).toBeNull();
});

it("has designed empty and error states", () => {
  render(<UploadView clients={[clientFiles({ schemaVersion: 1, id: "new" }), clientFiles({ schemaVersion: 2, id: "old" })]} />);
  expect(screen.getByText(/No files yet/)).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toMatch(/schemaVersion 2/);
  cleanup();
  render(<UploadView clients={[]} />);
  expect(screen.getByText(/No clients yet/)).toBeTruthy();
});
