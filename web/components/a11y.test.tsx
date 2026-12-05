import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import receipts from "../public/data/receipts.json";
import ReceiptsTab from "./ReceiptsTab";
import SourceDrawer from "./SourceDrawer";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open sources</button>
      {open && (
        <SourceDrawer labelledBy="t" onClose={() => setOpen(false)}>
          <h3 id="t">Bank balance</h3>
          <button onClick={() => setOpen(false)}>Close</button>
          <a href="#x">file.csv</a>
        </SourceDrawer>
      )}
    </>
  );
}

it("source drawer is a labelled modal dialog: focus moves in, Tab wraps, Esc closes and focus returns; keys owned by another layer are ignored", () => {
  render(<Harness />);
  const opener = screen.getByText("Open sources");
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: "Bank balance" });
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(document.activeElement).toBe(screen.getByText("Close"));
  screen.getByText("file.csv").focus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(document.activeElement).toBe(screen.getByText("Close"));
  const other = document.body.appendChild(document.createElement("input"));
  other.focus();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  other.remove();
  screen.getByText("Close").focus();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it("receipt approve buttons name the item and amount; status pills carry a label", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(receipts))));
  await act(async () => { render(<ReceiptsTab open={() => {}} />); });
  const ready = receipts.items.filter((i) => i.status === "ready");
  for (const i of ready) screen.getByRole("button", { name: `Approve receipt ${i.id} — ${i.amount.display}` });
  screen.getByRole("button", { name: `Approve all ${ready.length} ready receipts` });
  expect(screen.getAllByText("Status:", { exact: false }).length).toBeGreaterThan(0);
});
