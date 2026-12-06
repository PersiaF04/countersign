import { expect, it } from "vitest";
import { caseById, CASES } from "./cases";
import { chipLabel, evidenceChips } from "./evidence";

it("labels a file by kind and short name", () => {
  expect(chipLabel("clients/larkhall/bank/2026-11.csv")).toEqual({ kind: "Bank CSV", name: "2026-11" });
  expect(chipLabel("this-week/larkhall/email/2026-12-01_1830_fwd_steamline_supply.eml")).toEqual({ kind: "Email", name: "fwd steamline supply" });
  expect(chipLabel("this-week/larkhall/whatsapp/WhatsApp Chat - Maya Fernandes/_chat.txt")).toEqual({ kind: "WhatsApp", name: "Maya Fernandes" });
});

it("every sample case has evidence, one chip per file, the ask first", () => {
  for (const c of CASES) {
    const chips = evidenceChips(c);
    expect(chips.length, c.id).toBeGreaterThan(0);
    expect(new Set(chips.map((x) => x.file)).size).toBe(chips.length);
    if (c.ask.source) expect(chips[0].file).toBe(c.ask.source.file);
  }
  expect(evidenceChips(caseById("larkhall-deal-check")!).every((x) => x.sources.length > 0)).toBe(true);
});
