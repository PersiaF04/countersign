import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import run from "../public/data/larkhall/payment_run.json";
import PaymentRun, { fileCount, summaryLine, type Run } from "./PaymentRun";

const serve = (status: number, body: unknown = run) =>
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status === 200, status, json: async () => body })));
afterEach(() => vi.unstubAllGlobals());

test("summary counts held lines and their money, not a total of unlike lines", () => {
  expect(summaryLine(run as Run)).toBe("1 of 4 held — £4,324.00");
  expect(summaryLine({ ...run, summary: { ...run.summary, hold: 0, check: 1 } } as Run)).toBe("1 of 4 to check");
  expect(fileCount(run as Run)).toBe(10);
});

test("only the held line gets the red edge, and every amount links to its run row", async () => {
  serve(200);
  render(<PaymentRun client="larkhall" url="/data/larkhall/payment_run.json" />);
  const items = await screen.findAllByRole("listitem");
  expect(items.filter((li) => li.className.includes("border-l-alert")).map((li) => li.dataset.status)).toEqual(["hold"]);
  expect(items.filter((li) => li.className.includes("bg-alert"))).toEqual([]);
  expect(screen.getByRole("link", { name: "£4,324.00" }).getAttribute("href")).toMatch(/payment-runs\/2026-12-07\.csv#L2$/);
  expect(screen.getByRole("link", { name: "£4,324.00" }).className).not.toContain("font-mono");
});

test("every source ref stays unbroken and keeps its full path in the title", async () => {
  serve(200);
  render(<PaymentRun client="larkhall" url="/data/larkhall/payment_run.json" />);
  await screen.findAllByRole("listitem");
  const refs = screen.getAllByRole("link").filter((a) => a.className.includes("whitespace-nowrap"));
  expect(refs.length).toBeGreaterThan(1);
  for (const a of refs) expect(a.title).toBeTruthy();
});

test("no run file shows the empty state; a failed load shows an error", async () => {
  serve(404);
  const { unmount } = render(<PaymentRun client="larkhall" url="/x.json" />);
  expect(await screen.findByRole("heading", { name: "No run yet" })).toBeTruthy();
  unmount();
  serve(500);
  render(<PaymentRun client="larkhall" url="/x.json" />);
  expect(await screen.findByRole("alert")).toBeTruthy();
});
