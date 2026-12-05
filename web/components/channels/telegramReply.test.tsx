import { describe, expect, it } from "vitest";
import deal from "../../public/data/deal.json";
import { buildDealReply } from "./telegramReply";

describe("buildDealReply", () => {
  it("matches the n8n Build reply node for the checked deal", () => {
    const parts = buildDealReply(deal).split("\n\n");
    expect(parts[1]).toBe(deal.verdict.headline + ".");
    expect(parts[2]).toContain("£4,324.00 is on hold. Phone Bluebell on their known number");
    expect(parts[3]).toBe("One question: " + deal.question_for_maya.text);
  });

  it("skips the alert line when there is no alert", () => {
    expect(buildDealReply({ verdict: { headline: "Yes" } })).not.toContain("Also:");
  });
});
