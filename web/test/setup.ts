// jsdom does not implement ResizeObserver (used by MobileMore's collapse guard).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
