import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ReceiptUpload from "./ReceiptUpload";

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

const jpg = (name = "receipt.jpg") => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])], name, { type: "image/jpeg" });

it("posts file, client and checked read to /api/intake and surfaces proposed matches for review", async () => {
  const intakeForms: FormData[] = [];
  const open = vi.fn();
  const onDecide = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/receipt-read") return new Response(JSON.stringify({ amount_pence: 4799, date: "2026-10-03", replayed: false }));
    if (url === "/api/intake") {
      intakeForms.push(init!.body as FormData);
      return new Response(JSON.stringify({
        id: "f-111", stored: { hash: "abc", path: "kk/larkhall/abc.jpg" }, duplicate: false, needs_review: true,
        proposal: {
          client: "larkhall", kind: "document",
          match: {
            bank_line: { date: "2026-10-03", pence: 4799, payee: "LONDON DIRECT ONLINE", source: { file: "clients/larkhall/bank/2026-10.csv", row: 7 } },
            confidence: "high", reason: "Same amount to the penny",
          },
        },
      }));
    }
    return new Response("not found", { status: 404 });
  }));

  render(<ReceiptUpload client="larkhall" open={open} onDecide={onDecide} />);
  fireEvent.change(screen.getByLabelText("Supplier (optional)"), { target: { value: "London Direct" } });
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [jpg()] } });

  expect(await screen.findByText("Proposed match: needs your review")).toBeTruthy();
  expect(intakeForms).toHaveLength(1);
  expect(intakeForms[0].get("channel")).toBe("upload");
  expect(intakeForms[0].get("client")).toBe("larkhall");
  expect(JSON.parse(String(intakeForms[0].get("read")))).toEqual({ amount_pence: 4799, date: "2026-10-03", supplier: "London Direct", replayed: false });

  fireEvent.click(screen.getByRole("button", { name: "£47.99" }));
  expect(open.mock.calls[0][0].sources[0]).toEqual({ file: "clients/larkhall/bank/2026-10.csv", row: 7 });

  expect(onDecide).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Approve proposed match LONDON DIRECT ONLINE £47.99" }));
  expect(onDecide).toHaveBeenCalledWith("f-111:2026-10-03:4799:LONDON DIRECT ONLINE", "approve", "LONDON DIRECT ONLINE");

  // Pending upload survives leaving and returning to the tab.
  cleanup();
  render(<ReceiptUpload client="larkhall" open={open} onDecide={onDecide} />);
  expect(await screen.findByText("Proposed match: needs your review")).toBeTruthy();
});

it("gives duplicate: true its own quiet state with no approval buttons", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/receipt-read") return new Response(JSON.stringify({ amount_pence: null, date: null, replayed: true }));
    return new Response(JSON.stringify({
      id: "f-dup", stored: { hash: "abc", path: "kk/larkhall/abc.jpg" }, duplicate: true, proposal: { client: "larkhall", kind: "file" }, needs_review: true,
    }));
  }));
  render(<ReceiptUpload client="larkhall" />);
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [jpg("again.jpg")] } });
  expect(await screen.findByText("Already on file")).toBeTruthy();
  expect(screen.getByText(/Not stored twice/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
});

it("handles unrouted _inbox items, 404 when /api/intake is not live yet, and disallowed file types", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response("not found", { status: 404 })) // receipt-read
    .mockResolvedValueOnce(new Response("not found", { status: 404 })) // intake 404
    .mockResolvedValueOnce(new Response("not found", { status: 404 })) // receipt-read
    .mockResolvedValueOnce(new Response(JSON.stringify({
      id: "f-inb", stored: { hash: "def", path: "kk/_inbox/def.jpg" }, duplicate: false, proposal: { client: "_inbox", kind: "file" }, needs_review: true,
    })));
  vi.stubGlobal("fetch", fetchMock);
  render(<ReceiptUpload clients={[{ id: "larkhall", name: "Larkhall" }]} />);
  const input = document.querySelector("input[type=file]")!;

  fireEvent.change(input, { target: { files: [new File(["exe"], "bad.exe")] } });
  expect(await screen.findByText(/File type not allowed/)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();

  fireEvent.change(input, { target: { files: [jpg("wait.jpg")] } });
  expect(await screen.findByText(/Intake route not live yet/)).toBeTruthy();

  fireEvent.change(input, { target: { files: [jpg("inbox.jpg")] } });
  expect(await screen.findByText(/Stored unrouted in _inbox/)).toBeTruthy();
});
