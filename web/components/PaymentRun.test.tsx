import { fireEvent, render, screen } from "@testing-library/react";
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

test("'Check this run' posts the file and shows the checked run; an error names the problem", async () => {
  const calls: [string, RequestInit | undefined][] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => {
    calls.push([u, i]);
    if (u === "/api/payment-runs") return { ok: true, status: 200, json: async () => ({ ...run, heldCsv: "line,payee\n2,Bluebell\n" }) };
    return { ok: false, status: 404, json: async () => ({}) };
  }));
  render(<PaymentRun client="larkhall" />);
  const input = document.querySelector("input[type=file]")!;
  fireEvent.change(input, { target: { files: [new File(["payee,amount\nA,1\n"], "2026-12-07.csv", { type: "text/csv" })] } });
  expect(await screen.findByRole("link", { name: "£4,324.00" })).toBeTruthy();
  const [u, i] = calls.find(([x]) => x === "/api/payment-runs")!;
  expect(i?.method).toBe("POST");
  expect((i?.body as FormData).get("client")).toBe("larkhall");
  expect((i?.body as FormData).get("file")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Download held lines (CSV)" })).toBeTruthy();
});

test("a rejected check shows the route's reason and keeps the screen", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: "row 3: amount is not a number" }) })));
  render(<PaymentRun client="larkhall" />);
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "bad.csv")] } });
  expect((await screen.findByRole("alert")).textContent).toContain("row 3: amount is not a number");
});

test("the run is checked for the picked client, not the one on display", async () => {
  const calls: [string, RequestInit | undefined][] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => {
    calls.push([u, i]);
    if (u === "/api/payment-runs") return { ok: true, status: 200, json: async () => run };
    return { ok: false, status: 404, json: async () => ({}) };
  }));
  render(<PaymentRun client="larkhall" clients={[{ id: "carter", name: "Carter Builders" }, { id: "larkhall", name: "Larkhall Joinery" }]} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Client to check this run for" }), { target: { value: "carter" } });
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["payee\nA\n"], "run.csv")] } });
  await screen.findByRole("link", { name: "£4,324.00" });
  expect((calls.find(([u]) => u === "/api/payment-runs")![1]?.body as FormData).get("client")).toBe("carter");
});

test("an uploaded run's source is text with the engine's excerpt, not a dead link", async () => {
  const up = { ...run, run: { ...run.run, file: "run.csv" },
    lines: [{ ...run.lines[0], source: { file: "run.csv", row: 2, excerpt: "Bluebell Coffee Imports,12-39-99,99887766,,4324.00,BCI-5549,", root: "firm" } }] };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => up })));
  render(<PaymentRun client="larkhall" />);
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "run.csv")] } });
  await screen.findAllByRole("listitem");
  expect(screen.queryByRole("link", { name: "£4,324.00" })).toBeNull();
  expect(screen.getByText("£4,324.00").getAttribute("title")).toContain("Bluebell Coffee Imports,12-39-99");
});
