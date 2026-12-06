import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import UploadDrop, { readFile } from "./UploadDrop";

afterEach(() => { cleanup(); localStorage.clear(); });

const profiles = [{ id: "signed-amount", match: ["Date", "Description", "Amount", "Balance"] }];
const csv = (name: string, text: string) => new File([text], name, { type: "text/csv" });

it("reads a known layout and explains files it can't read", async () => {
  expect(await readFile(csv("a.csv", "\uFEFFDate,Description,Amount,Balance\n01/11/2026,Rent,-5.00,10.00\n\n"), profiles))
    .toEqual({ name: "a.csv", profile: "signed-amount", rows: 1 });
  expect((await readFile(csv("s.pdf", "%PDF"), profiles)).reason).toMatch(/^PDF statement/);
  expect((await readFile(csv("q.csv", 'Date,"Payee ""name""",Value\n'), profiles)).headers).toEqual(["Date", 'Payee "name"', "Value"]);
  expect((await readFile(new File([new Uint8Array([0x44, 0x61, 0x74, 0x65, 0x2c, 0xa3, 0x20, 0x4f, 0x75, 0x74, 0x0a])], "w.csv"), profiles)).headers).toEqual(["Date", "£ Out"]);
  expect((await readFile(new File([new Uint8Array([0xff, 0xfe, 0x44, 0x00])], "u.csv"), profiles)).reason).toMatch(/^UTF-16 text/);
  expect((await readFile(csv("e.csv", "\n"), profiles)).reason).toBe("the file is empty");
});

it("shows the headers of an unknown layout, maps them, and remembers the mapping in this browser only", async () => {
  render(<UploadDrop profiles={profiles} />);
  expect(screen.getByText(/Nothing is uploaded or stored yet/)).toBeTruthy();
  const input = document.querySelector("input[type=file]")!;
  fireEvent.change(input, { target: { files: [csv("b.csv", 'Posted,"Memo, text",Value\n2026-11-01,Rent,-5\n'), csv("p.jpg", "x"), csv("b2.csv", 'Value,Posted,"Memo, text"\n')] } });
  expect(await screen.findByText("Read 2 of 3 files")).toBeTruthy();
  expect(screen.getByText(/columns: Posted, Memo, text, Value\./)).toBeTruthy();
  expect(screen.getByText(/Couldn't read: photo/)).toBeTruthy();
  expect(screen.getByText("Same columns as b.csv: map them once, above.")).toBeTruthy();
  for (const [label, col] of [["Date", "Posted"], ["Description", "Memo, text"], ["Amount or money out", "Value"]])
    fireEvent.change(screen.getByLabelText(label), { target: { value: col } });
  expect(await screen.findByText(/^Mapped\. Saved in this browser only/)).toBeTruthy();
  cleanup();
  render(<UploadDrop profiles={profiles} />);
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [csv("c.csv", "Posted,\"Memo, text\",Value\n")] } });
  expect(await screen.findByText(/^Mapped\./)).toBeTruthy();
});

it("a finished mapping posts to /api/bank-profiles as the firm's profile (#210)", async () => {
  const posts: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { posts.push(init!); return new Response("{}", { status: 201 }); }));
  render(<UploadDrop profiles={profiles} />);
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [csv("nw-savings.csv", "When,Narrative,Paid out,Paid in\n01/11/2026,Rent,5.00,\n")] } });
  await screen.findByText(/columns: When, Narrative, Paid out, Paid in/);
  for (const [label, col] of [["Date", "When"], ["Description", "Narrative"], ["Amount or money out", "Paid out"], ["Money in (if separate)", "Paid in"]])
    fireEvent.change(screen.getByLabelText(label), { target: { value: col } });
  await act(async () => {});
  const { profile } = JSON.parse(posts.at(-1)!.body as string);
  expect(profile).toMatchObject({ id: "firm-nw-savings", match: ["When", "Narrative", "Paid out", "Paid in"],
    date: { column: "When", format: "%d/%m/%Y" }, amount: { debit: "Paid out", credit: "Paid in" }, description: "Narrative" });
  expect(screen.getByText(/^Mapped and saved for the firm/)).toBeTruthy();
  vi.unstubAllGlobals();
});
