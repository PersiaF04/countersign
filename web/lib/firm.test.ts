import { expect, it } from "vitest";
import { FIRM, FIRM_CONFIG, IS_SAMPLE_FIRM, REVIEWER, REVIEWER_TEL, parseFirm } from "./firm";

it("reads the sample firm's names and sign-off line from firm.json", () => {
  expect(FIRM).toBe("Keane & Keith");
  expect(REVIEWER).toBe("Fiona Keane");
  expect(REVIEWER_TEL).toBe("tel:+442079460190");
  expect(IS_SAMPLE_FIRM).toBe(true);
  expect(FIRM_CONFIG.signOff).toBe("Fiona Keane, Keane & Keith");
  expect(FIRM_CONFIG.reviewers.every((r) => r.source?.file === "HANDBOOK.md")).toBe(true);
});

it("reads a new firm with no reviewers, channels or sign-off line as empty", () => {
  const f = parseFirm({ schemaVersion: 1, id: "new", name: "New Practice" });
  expect(f).toMatchObject({ sample: false, signOff: "", reviewers: [], channels: [], timezone: "Europe/London" });
});

it("refuses a firm.json version it cannot read", () => {
  expect(() => parseFirm({ schemaVersion: 2, id: "x", name: "X" })).toThrow(/schemaVersion 2/);
});
