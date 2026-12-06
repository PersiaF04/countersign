import { expect, it } from "vitest";
import { clientFiles } from "./upload";

const m = { schemaVersion: 1, id: "larkhall", name: "Larkhall", evidence: [{ kind: "transaction", path: "clients/larkhall/bank/2026-11.csv", parser: "bank_csv" }] };

it("lists manifest evidence and the inbox once each, and what could not be read", () => {
  const c = clientFiles(m, {
    imported: [{ file: "clients/larkhall/bank/2026-11.csv", kind: "bank_csv" }, { file: "chat.txt", kind: "whatsapp_chat", records: 72 }],
    needs_person: [{ file: "a.jpg", reason: "photo (JPEG): no receipt reader yet" }],
    duplicates: [{ file: "b.pdf", reason: "already imported: b.xml" }],
  });
  expect(c.read.map((f) => f.file)).toEqual(["clients/larkhall/bank/2026-11.csv", "chat.txt"]);
  expect(c.unread.map((f) => f.file)).toEqual(["a.jpg", "b.pdf"]);
});

it("reports an unsupported manifest instead of guessing", () => {
  expect(clientFiles({ ...m, schemaVersion: 2 }).error).toMatch(/schemaVersion 2/);
  expect(clientFiles({ schemaVersion: 1, id: "new" })).toMatchObject({ name: "new", read: [], unread: [] });
});
