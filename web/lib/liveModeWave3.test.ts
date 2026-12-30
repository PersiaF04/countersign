import { describe, expect, it } from "vitest";

import { SEND_TEST_OK, SEND_TEST_REFUSED, SEND_TEST_SCRIPT } from "./liveMode";

describe("send-test shapes (#580 wave 3)", () => {
  it("SEND_TEST_OK matches the success line with an execution id only", () => {
    expect(SEND_TEST_OK.test("Sent to the team's test chat · n8n execution fake-1")).toBe(true);
    expect(SEND_TEST_OK.test("Sent to the team's test chat · n8n execution ")).toBe(false);
    expect(SEND_TEST_OK.test("Sent to the team's test chat")).toBe(false);
  });

  it("SEND_TEST_REFUSED names all three settings", () => {
    for (const name of ["COUNTERSIGN_TEST_CHAT_ID", "N8N_DELIVERY_WEBHOOK", "N8N_DELIVERY_SECRET"]) expect(SEND_TEST_REFUSED).toContain(name);
    expect(SEND_TEST_REFUSED.startsWith("Not sent: ")).toBe(true);
  });

  it("SEND_TEST_SCRIPT is relative to web/", () => {
    expect(SEND_TEST_SCRIPT).toBe("scripts/send-test.mjs");
  });
});
