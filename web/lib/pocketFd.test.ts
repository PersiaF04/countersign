import { describe, expect, it } from "vitest";
import deal from "../public/data/deal.json";
import { CASES, caseById } from "./cases";
import { checkDraft } from "./figureCheck";
import type { Deal } from "./deal";
import { pocketAnswer, ruleFor } from "./pocketFd";

describe("pocketAnswer", () => {
  it("answers Maya's question with the deal's figure and the rule that changed it", () => {
    const { text, rule } = pocketAnswer(caseById("larkhall-deal-check")!);
    expect(text).toContain("-£9,104.81");
    expect(text).toContain("£4,324.00");
    expect(rule?.url).toBe("https://www.ncsc.gov.uk/guidance/business-email-compromise");
    expect(text.endsWith(`The rule that changed it: ${rule!.name}.`)).toBe(true);
    expect(checkDraft(text, deal as unknown as Deal).unmatched).toEqual([]);
  });

  it("quotes only the case's own figures, for every case with a rule", () => {
    const withRule = CASES.filter((c) => ruleFor(c));
    expect(withRule.map((c) => c.id)).toContain("larkhall-vat-check");
    for (const c of withRule) {
      const { text, rule, figures } = pocketAnswer(c);
      expect(text).toContain(rule!.name);
      const caught = c.alerts.find((a) => a.rule?.name === rule!.name);
      if (caught) expect(text, c.id).toContain(caught.title);
      const known = [c.verdict.headline, ...c.alerts.map((a) => a.title), ...figures.map((f) => f.display)].join(" ");
      for (const m of text.match(/-?£[\d,]+(\.\d\d)?/g) ?? []) expect(known, `${c.id} ${m}`).toContain(m);
      expect(figures.length, c.id).toBeGreaterThan(0);
    }
  });
});
