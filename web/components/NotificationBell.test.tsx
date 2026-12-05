import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import dealJson from "../public/data/deal.json";
import receiptsJson from "../public/data/receipts.json";
import { record } from "../lib/notifications";
import NotificationBell from "./NotificationBell";

const serve = (files: Record<string, unknown>) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url in files ? new Response(JSON.stringify(files[url])) : new Response("", { status: 404 }))));
const bell = () => screen.getByRole("button", { name: /Notifications/ });
const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows an honest empty state when there is no data and no session activity", async () => {
  serve({});
  render(<NotificationBell />);
  await flush();
  expect(bell().getAttribute("aria-label")).toBe("Notifications, 0 unread");
  fireEvent.click(bell());
  expect(screen.getByText(/Nothing needs you/)).toBeTruthy();
});

it("derives the alert and missing receipts from the real JSON, then adds session events", async () => {
  serve({ "/data/deal.json": dealJson, "/data/receipts.json": receiptsJson });
  render(<NotificationBell />);
  await flush();
  const missing = receiptsJson.items.filter((i) => i.status === "missing").length;
  expect(bell().getAttribute("aria-label")).toBe("Notifications, 2 unread");
  fireEvent.click(bell());
  expect(screen.getByText(dealJson.alerts[0].title)).toBeTruthy();
  expect(screen.getByText(`${missing} receipts missing`)).toBeTruthy();

  act(() => record({ kind: "hold", logged: true, id: 7, at: new Date().toISOString() }));
  expect(screen.getByText("n8n logged the payment hold #7")).toBeTruthy();
  act(() => record({ kind: "decision", item: `alert:${dealJson.alerts[0].id}`, action: "hold", saved: "Saved via n8n", at: new Date().toISOString() }));
  expect(screen.getByText(`Resolved: ${dealJson.alerts[0].title}`)).toBeTruthy();
  expect(bell().getAttribute("aria-label")).toBe("Notifications, 3 unread");

  fireEvent.click(screen.getByText("Mark all read"));
  expect(bell().getAttribute("aria-label")).toBe("Notifications, 0 unread");
});
