import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest runs without globals, so Testing Library's auto-cleanup never registers. Unmount after
// every test so effects (CashChart's morph rAF, observers) end before jsdom is torn down.
afterEach(cleanup);

// jsdom does not implement ResizeObserver (used by MobileMore's collapse guard).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// jsdom has no matchMedia either; default to "no preference". Tests may stub their own.
globalThis.matchMedia ??= ((media: string) => ({
  matches: false, media, onchange: null,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
})) as unknown as typeof matchMedia;
