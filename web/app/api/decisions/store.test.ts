// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import replay from "../../../public/data/replay/draft.json";
import { memoryAuthStore } from "../../../lib/auth/store";
import type { AuditRow } from "../../../lib/auth/types";
import { openDb } from "../../../lib/caseStoreSqlite";
import { sqliteAudit, sqliteDecisions } from "../../../lib/decisionStoreSqlite";
import { GET, POST } from "./route";

const post = async (body: object) =>
  (await POST(new Request("http://localhost/api/decisions", { method: "POST", body: JSON.stringify(body) }))).json();

// The decision log's contract runs against the session-only log and the SQLite log (#339).
describe.each([["memory", ""], ["sqlite", ":memory:"]])("decision log on %s", (store, db) => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps every decision newest first and says whether it is durable", async () => {
    for (const [k, v] of [["N8N_DECISION_WEBHOOK", ""], ["KV_REST_API_URL", ""], ["COUNTERSIGN_DB", db]]) vi.stubEnv(k, v);
    const first = await post({ item: "question:x", action: "hold", note: `${store}-1` });
    await post({ item: "question:x", action: "approve", note: `${store}-2` });
    const out = await (await GET(new Request("http://localhost/api/decisions"))).json();
    expect(out).toMatchObject({ store, durable: store === "sqlite" });
    expect(out.decisions.slice(0, 2).map((d: { note: string }) => d.note)).toEqual([`${store}-2`, `${store}-1`]);
    expect(first).toMatchObject(store === "sqlite" ? { persisted: true, via: "sqlite" } : { persisted: false });
  });

  it("keeps the checked reply with its case and client when the log is the only copy", async () => {
    for (const [k, v] of [["N8N_DECISION_WEBHOOK", ""], ["KV_REST_API_URL", ""], ["COUNTERSIGN_DB", db]]) vi.stubEnv(k, v);
    await post({ item: "deal", action: "approve", text: replay.draft });
    const { decisions } = await (await GET(new Request("http://localhost/api/decisions"))).json();
    expect(decisions[0]).toMatchObject({ item: "deal", text: replay.draft, case_id: "larkhall-deal-check", client_id: "larkhall" });
  });
});

it("sqliteDecisions scopes every read to its firm", () => {
  const db = openDb(":memory:");
  const a = sqliteDecisions(db, "firm-a"), b = sqliteDecisions(db, "firm-b");
  const entry = (n: number) => ({ item: "case:a", action: "approve", by: "R", at: `2026-12-0${n}T09:00:00.000Z` });
  a.record(entry(1));
  a.record(entry(2));
  expect(a.list(1)).toEqual([entry(2)]);
  expect(b.list(50)).toEqual([]);
});

// The audit half of the AuthStore port, against the memory adapter and the SQLite table.
describe.each([["memory", () => memoryAuthStore()], ["sqlite", () => sqliteAudit(openDb(":memory:"))]])("audit log on %s", (_, make) => {
  const row = (id: string, firmId: string, detail?: string): AuditRow =>
    ({ id, at: "2026-12-06T12:00:00.000Z", firmId, userId: "u1", action: "decision", target: "case:a", ...(detail && { detail }) });

  it("is append-only, newest first and per firm", () => {
    const s = make();
    s.appendAudit(row("1", "firm-a", "approve"));
    s.appendAudit(row("2", "firm-a"));
    s.appendAudit(row("3", "firm-b"));
    expect(s.listAudit("firm-a")).toEqual([row("2", "firm-a"), row("1", "firm-a", "approve")]);
    expect(s.listAudit("firm-c")).toEqual([]);
  });
});
