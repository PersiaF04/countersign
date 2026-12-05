import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, isAllowed, formatQueue, formatCase, formatHeld, gbp } from "./commands.mjs";

const CASES = [
  {
    id: "hughes-cis-check", kind: "cis-check",
    client: { id: "hughes", name: "Hughes Build & Renovate", contact: "Sam Hughes" },
    title: "CIS deducted at 30%", status: "needs-review", due: null,
    atRisk_pence: 57800, headline: "£578.00 over-deducted by Brixmoor",
    alerts: [], url: "https://example.test/cases/hughes-cis-check",
  },
  {
    id: "larkhall-deal-check", kind: "deal-check",
    client: { id: "larkhall", name: "Larkhall Coffee Roasters", contact: "Maya Fernandes" },
    title: "Steamline 1,400 kg/month order", status: "on-hold", due: "2026-12-11",
    atRisk_pence: 432400, headline: "Yes, only if 30-day terms",
    alerts: [{ title: "Bluebell BCI-5549 bank change", amount_pence: 432400 }],
    url: "https://example.test/cases/larkhall-deal-check",
  },
  {
    id: "jordan-lee-tax-bill-check", kind: "tax-bill-check",
    client: { id: "jordan-lee", name: "Jordan Lee Studio", contact: "Jordan Lee" },
    title: "Self-assessment tax bill", status: "needs-review", due: "2027-01-31",
    atRisk_pence: 0, headline: "Set aside for Jan payment",
    alerts: [], url: "https://example.test/cases/jordan-lee-tax-bill-check",
  },
];

test("parseCommand parses /queue, /case, /held and ignores non-commands", () => {
  assert.deepEqual(parseCommand("/queue"), { cmd: "queue", arg: "" });
  assert.deepEqual(parseCommand("/case larkhall"), { cmd: "case", arg: "larkhall" });
  assert.deepEqual(parseCommand("/held@larkhall_fiona_bot"), { cmd: "held", arg: "" });
  assert.equal(parseCommand("can I take it?"), null);
  assert.equal(parseCommand("/unknown foo"), null);
  assert.equal(parseCommand(""), null);
});

test("isAllowed allows TEST_CHAT_ID and rejects wrong chat ids", () => {
  assert.equal(isAllowed("TEST_CHAT_ID"), true);
  assert.equal(isAllowed("999999"), false);
  assert.equal(isAllowed(123456), false);
  assert.equal(isAllowed(null), false);
});

test("formatQueue lists held cases first with pence formatted in GBP", () => {
  const lines = formatQueue(CASES).split("\n");
  assert.match(lines[0], /3 cases, 1 held/);
  assert.match(lines[1], /^\[HELD\] Larkhall Coffee Roasters.*£4,324\.00/);
  assert.match(lines[2], /^\[REVIEW\] Jordan Lee Studio/);
  assert.match(lines[3], /^\[REVIEW\] Hughes Build & Renovate.*£578\.00/);
});

test("formatCase filters by fuzzy client id or name", () => {
  const out = formatCase(CASES, "larkhall");
  assert.match(out, /Larkhall Coffee Roasters/);
  assert.match(out, /Bluebell BCI-5549 bank change \(£4,324\.00\)/);
  assert.doesNotMatch(out, /Hughes/);
  assert.match(formatCase(CASES, "jordan lee"), /Jordan Lee Studio/);
  assert.match(formatCase(CASES, "unknown"), /No cases matching/);
  assert.equal(formatCase(CASES, ""), "Usage: /case <client>");
});

test("formatHeld shows only held cases and totals held pence in code", () => {
  const out = formatHeld(CASES);
  assert.match(out, /^Held \(1, £4,324\.00\):/);
  assert.match(out, /Larkhall Coffee Roasters: Bluebell BCI-5549 bank change \(£4,324\.00\)/);
  assert.doesNotMatch(out, /Hughes|Jordan Lee/);
  assert.equal(formatHeld([CASES[0]]), "No held cases.");
  const unpriced = { ...CASES[2], status: "on-hold", alerts: [{ title: "VAT threshold crossed", amount_pence: null }] };
  assert.doesNotMatch(formatHeld([unpriced]), /£0\.00/);
  assert.doesNotMatch(formatCase([unpriced], "jordan"), /£0\.00/);
  assert.equal(gbp(-910481), "-£9,104.81");
});
