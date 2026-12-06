import { expect, it } from "vitest";

import { receiptsData } from "./data";

it("returns the bundled receipts and intake proposals for a client with a chase, null otherwise", () => {
  expect(receiptsData("nobody")).toBeNull();
  const r = receiptsData("larkhall");
  expect(r?.data.client).toBe("larkhall");
  expect(r?.data.items?.length).toBeGreaterThan(0);
  expect(r?.proposals.length).toBeGreaterThan(0);
});
