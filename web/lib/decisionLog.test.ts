import { describe, expect, it } from "vitest";
import { DECISION_KINDS, kindOf } from "./decisionLog";

describe("decision kind (#456)", () => {
  it("reads an old entry without a kind as an answer", () => {
    expect(kindOf({})).toBe("answer");
    expect(kindOf({ kind: "answer" })).toBe("answer");
  });

  it("keeps catch.resolved and knows only the two kinds", () => {
    expect(kindOf({ kind: "catch.resolved" })).toBe("catch.resolved");
    expect(DECISION_KINDS).toEqual(["answer", "catch.resolved"]);
  });
});
