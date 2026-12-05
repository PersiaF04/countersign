// @vitest-environment node
import { describe, expect, it } from "vitest";
import { POST } from "./route";

const BOUNDARY = "----vitest-boundary";
const multipart = (parts: { name: string; file?: Blob; value?: string }[]) => {
  const chunks: string[] = [];
  for (const p of parts) {
    chunks.push(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="${p.name}"${p.file ? '; filename="receipt.jpg"' : ""}\r\n`);
    if (p.file) {
      chunks.push(`Content-Type: ${p.file.type || "application/octet-stream"}\r\n\r\n`);
      chunks.push('receipt-bytes');
      chunks.push(`\r\n`);
    } else {
      chunks.push(`\r\n${p.value ?? ""}\r\n`);
    }
  }
  chunks.push(`--${BOUNDARY}--\r\n`);
  const body = new Blob(chunks);
  return new Request("http://localhost/api/receipt-read", {
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${BOUNDARY}` },
    body,
  });
};

describe("POST /api/receipt-read", () => {
  it("replays the recorded read when there is no model key", async () => {
    const res = await POST(multipart([{ name: "file", file: new Blob(['x'], { type: "image/jpeg" }) }]));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.replayed).toBe(true);
    expect(body.replay_reason).toBe("no API key");
    expect(body.amount_pence).toBeNull();
    expect(body.date).toBeNull();
  });

  it("rejects a request without a file", async () => {
    const res = await POST(multipart([{ name: "instruction", value: "x" }]));
    expect(res.status).toBe(400);
  });
});
