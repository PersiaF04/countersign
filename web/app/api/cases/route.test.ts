import { afterEach, describe, expect, it, vi } from "vitest";

import { CASES } from "../../../lib/cases";
import { caseJson } from "./caseJson";
import { GET } from "./route";
import { GET as GET_ONE } from "./[id]/route";

const KEYS = ["id", "kind", "client", "title", "status", "due", "atRisk_pence", "headline", "question", "alerts", "url"];
const req = (path: string) => new Request(`http://localhost${path}`);
const one = (id: string) => GET_ONE(req(`/api/cases/${id}`), { params: Promise.resolve({ id }) });

describe("GET /api/cases", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lists every case with all documented keys", async () => {
    const res = await GET(req("/api/cases"));
    expect(res.status).toBe(200);
    const rows = await res.json();
    expect(rows.map((r: { id: string }) => r.id)).toEqual(CASES.map((c) => c.id));
    for (const r of rows) {
      expect(Object.keys(r).sort()).toEqual([...KEYS].sort());
      expect(Object.keys(r.client).sort()).toEqual(["contact", "id", "name"]);
      expect(typeof r.atRisk_pence).toBe("number");
      for (const a of r.alerts) expect(Object.keys(a).sort()).toEqual(["amount_pence", "title"]);
      expect(r.url).toBe(`http://localhost/cases/${r.id}`);
    }
  });

  it("reports question only when we asked the client something — never the ask", async () => {
    for (const c of CASES) {
      expect(caseJson(c, "http://localhost").question).toBe(c.question?.text ?? null);
    }
    const noAsk = { ...CASES[0], question: undefined };
    expect(caseJson(noAsk, "http://localhost").question).toBeNull();
  });

  it("uses NEXT_PUBLIC_SITE_URL for absolute urls when set", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test/");
    const [row] = await (await GET(req("/api/cases"))).json();
    expect(row.url).toBe(`https://example.test/cases/${row.id}`);
  });
});

describe("GET /api/cases with COUNTERSIGN_DB (#339)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads the same cases through the SQLite store", async () => {
    vi.stubEnv("COUNTERSIGN_DB", ":memory:");
    const rows = await (await GET(req("/api/cases"))).json();
    expect(rows).toEqual(CASES.map((c) => caseJson(c, "http://localhost")));
    expect(await (await one(CASES[0].id)).json()).toEqual(rows[0]);
    expect((await one("no-such-case")).status).toBe(404);
  });
});

describe("GET /api/cases/[id]", () => {
  it("returns the same row as the list", async () => {
    for (const c of CASES) {
      const res = await one(c.id);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(caseJson(c, "http://localhost"));
    }
  });

  it("404s an unknown id", async () => {
    const res = await one("no-such-case");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown case" });
  });
});
