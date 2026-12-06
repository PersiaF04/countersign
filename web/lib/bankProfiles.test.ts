import { describe, expect, it } from "vitest";
import { PROFILE_ID, isUnknown, type InspectResponse } from "./bankProfiles";

describe("bank profile contract (#457)", () => {
  it("tells an unknown layout from a fit", () => {
    const unknown: InspectResponse = { unknown: true, headers: ["Posted"], sample_rows: [["03/10/2026"]] };
    const fit: InspectResponse = {
      profile: { id: "x", match: ["Date", "Amount", "Memo"], date: { column: "Date", format: "%d/%m/%Y" }, amount: { column: "Amount" }, description: "Memo" },
      origin: "firm", rows: 3,
    };
    expect(isUnknown(unknown)).toBe(true);
    expect(isUnknown(fit)).toBe(false);
  });

  it("allows only slug ids", () => {
    expect(PROFILE_ID.test("monzo-business")).toBe(true);
    expect(PROFILE_ID.test("../x")).toBe(false);
    expect(PROFILE_ID.test("Monzo")).toBe(false);
  });
});
