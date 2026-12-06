import { describe, expect, it } from "vitest";

import { fileType, sanitiseName } from "./intake";

const bytes = (...b: (number | string)[]) => new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe("sanitiseName", () => {
  it("keeps only the last path segment, so traversal can't leave the store", () => {
    expect(sanitiseName("../../etc/passwd")).toBe("passwd");
    expect(sanitiseName("..\\..\\win.ini")).toBe("win.ini");
    expect(sanitiseName("..")).toBe("file");
  });

  it("replaces unsafe characters and drops leading dots", () => {
    expect(sanitiseName(".hidden receipt (1).jpg")).toBe("hidden_receipt__1_.jpg");
    expect(sanitiseName("")).toBe("file");
  });

  it("keeps the extension when cutting a long name", () => {
    const out = sanitiseName(`${"a".repeat(200)}.pdf`);
    expect(out).toHaveLength(80);
    expect(out.endsWith(".pdf")).toBe(true);
    expect(sanitiseName(`${"a".repeat(100)}${".x".repeat(40)}.pdf`).startsWith(".")).toBe(false);
  });
});

describe("fileType", () => {
  it("accepts allowed types whose first bytes agree", () => {
    expect(fileType("r.JPG", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(fileType("r.png", bytes(0x89, "PNG"))).toBe("png");
    expect(fileType("r.pdf", bytes("%PDF-1.7"))).toBe("pdf");
    expect(fileType("r.heic", bytes(0, 0, 0, 24, "ftypheic"))).toBe("heic");
    expect(fileType("m.eml", bytes("From: a@b.example\r\n"))).toBe("eml");
    expect(fileType("s.csv", bytes("date,amount\n"))).toBe("csv");
  });

  it("refuses other extensions and bytes that disagree with the extension", () => {
    expect(fileType("x.exe", bytes("MZ"))).toBeUndefined();
    expect(fileType("noext", bytes("%PDF-"))).toBeUndefined();
    expect(fileType("r.pdf", bytes(0xff, 0xd8, 0xff))).toBeUndefined();
    expect(fileType("s.csv", bytes("a", 0, "b"))).toBeUndefined();
  });
});
