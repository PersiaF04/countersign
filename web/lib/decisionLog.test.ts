import { describe, expect, it } from "vitest";
import { DECISION_KINDS, kindOf } from "./decisionLog";

describe("decision kind (#456)", () => {
  it("reads an old entry without a kind as an answer", () => {
    expect(kindOf({})).toBe("answer");
    expect(kindOf({ kind: "answer" })).toBe("answer");
  });

  it("keeps catch.resolved and bank_change.released and knows only the three kinds", () => {
    expect(kindOf({ kind: "catch.resolved" })).toBe("catch.resolved");
    expect(kindOf({ kind: "bank_change.released" })).toBe("bank_change.released");
    expect(kindOf({ kind: "send" })).toBe("answer");
    expect(DECISION_KINDS).toEqual(["answer", "catch.resolved", "bank_change.released"]);
  });
});
