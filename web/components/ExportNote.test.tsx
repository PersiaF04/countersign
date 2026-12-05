import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Deal } from "../lib/deal";
import dealJson from "../public/data/deal.json";
import ExportNote, { composeNote } from "./ExportNote";

const deal = () => structuredClone(dealJson) as unknown as Deal;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("builds the note from deal.json and the current decisions", () => {
  const d = deal();
  const note = composeNote(d, [
    { item: "deal", action: "approve", at: "16:02:00", saved: "Saved via n8n" },
    { item: "alert:phish.bluebell", action: "hold", at: "16:01:00", saved: "Saved via n8n" },
  ]);
  expect(note).toContain(d.verdict.headline!);
  expect(note).toContain("BCI-5549: £4,324.00 due 9 Dec 2026. Payment held: yes.");
  expect(note).toContain("Action: Phone Bluebell on their known number (020 7946 0320).");
  expect(note).toContain("-£9,104.81 on 11 Mar 2027, with the deal on 60-day terms.");
  expect(note).toContain(d.question_for_maya!.text);
  expect(note).toContain("Deal: approve at 16:02:00 (Saved via n8n)");
  expect(note).toContain("Fiona's decision: hold at 16:01:00");

  d.series.low_point = { date: "2027-02-09", pence: 1033533, series: "with_deal_30" };
  expect(composeNote(d, [])).toContain("£10,335.33 on 9 Feb 2027, with the deal on 30-day terms.\n");
  expect(composeNote(d, [])).toContain("Deal: none recorded yet");
});

it("reports copy failure honestly when no clipboard path works", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new Error("denied")) } });
  document.execCommand = () => false;
  render(<ExportNote deal={deal()} decided={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "Note actions" }));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Copy note" })));
  expect(screen.getByRole("status").textContent).toBe("Copy failed: use Download .md");
});

it("says copied once the clipboard accepts the note", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<ExportNote deal={deal()} decided={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "Note actions" }));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Copy note" })));
  expect(writeText.mock.calls[0][0]).toContain("VERDICT");
  expect(screen.getByRole("status").textContent).toBe("Copied");
});
