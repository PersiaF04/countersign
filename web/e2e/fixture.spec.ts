import { expect, test } from "@playwright/test";

import { readCaptured, resetCaptured } from "../test/workflowFixtures";

// The app under test posts decisions to the test-only capture server, never to a real n8n.
test("decisions reach the test webhook capture fixture", async ({ request }) => {
  await resetCaptured();
  expect(await readCaptured()).toEqual([]);

  const res = await request.post("/api/decisions", { data: { item: "deal", action: "hold", note: "fixture check" } });
  expect(res.ok()).toBe(true);
  const out = (await res.json()) as { persisted: boolean; via?: string; id?: number };
  expect(out).toMatchObject({ persisted: true, via: "n8n", id: 1 });

  const captured = await readCaptured();
  expect(captured).toHaveLength(1);
  expect(captured[0].path).toBe("/decisions");
  expect(captured[0].body).toMatchObject({ item: "deal", action: "hold", note: "fixture check" });
  await resetCaptured();
});
